/**
 * "Quem atender agora": cada lead aparece uma vez, pelo motivo mais urgente.
 *
 * 1. Esperando resposta: o cliente escreveu e ninguém da equipe respondeu depois (só mensagem de
 *    pessoa; automação não conta).
 * 2. Tarefa vencida.
 * 3. Sem contato: ainda na etapa de entrada, sem contato registrado e sem mensagem da equipe.
 *    Quem saiu da etapa de entrada já foi tratado por alguém.
 */
export type Motivo = "esperando" | "tarefa" | "sem_contato";
export type OrdemSemContato = "recentes" | "antigos";

export interface LeadDaFila {
  id: string;
  created_at: string;
  stage_id?: string | null;
  assigned_to?: string | null;
  status?: string | null;
}

export interface EtapaDaFila {
  id: string;
  kind: string;
  is_entry?: boolean | null;
  order_index?: number | null;
}

export interface ConversaDoWhats {
  id: string;
  lead_id: string | null;
  status: string;
  last_inbound_at: string | null;
}

export interface DadosDaFila<L extends LeadDaFila> {
  leads: L[];
  etapas: EtapaDaFila[];
  /** Leads com ao menos um contato registrado à mão. */
  comContato: ReadonlySet<string>;
  conversas: ConversaDoWhats[];
  /** Última mensagem de PESSOA da equipe, por conversa. */
  respostaDaEquipe: ReadonlyMap<string, string>;
  chats: {
    lead_id: string | null;
    status: string;
    unread_agent: number | null;
    last_message_at: string | null;
    /** Alguma pessoa da equipe já escreveu nesta conversa. */
    respondido?: boolean;
  }[];
  tarefas: { lead_id: string; body: string; scheduled_for: string }[];
}

export interface ItemDaFila<L extends LeadDaFila> {
  lead: L;
  motivo: Motivo;
  /** Desde quando: início da espera, vencimento da tarefa ou chegada do lead. */
  desde: string;
  /** Texto da tarefa vencida. */
  tarefa?: string;
  /** Conversa do WhatsApp do sistema, para abrir direto nela. */
  conversaId?: string;
}

export function etapaDeEntrada(etapas: EtapaDaFila[]): EtapaDaFila | null {
  return (
    etapas.find((e) => e.is_entry) ??
    [...etapas].filter((e) => e.kind === "open").sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))[0] ??
    null
  );
}

const antes = (a: string, b: string) => Date.parse(a) - Date.parse(b);

export function montarFila<L extends LeadDaFila>(
  d: DadosDaFila<L>,
  agora: number,
  ordem: OrdemSemContato = "recentes",
): ItemDaFila<L>[] {
  const esperando = new Map<string, { desde: string; conversaId?: string }>();
  const marcarEspera = (lead: string, desde: string, conversaId?: string) => {
    const atual = esperando.get(lead);
    if (!atual || antes(desde, atual.desde) < 0) esperando.set(lead, { desde, conversaId });
  };
  const conversaDoLead = new Map<string, string>();
  const jaRespondidos = new Set<string>();
  for (const c of d.conversas) {
    if (!c.lead_id) continue;
    conversaDoLead.set(c.lead_id, c.id);
    const resposta = d.respostaDaEquipe.get(c.id);
    if (resposta) jaRespondidos.add(c.lead_id);
    if (c.status === "resolved" || !c.last_inbound_at) continue;
    if (!resposta || antes(resposta, c.last_inbound_at) < 0) marcarEspera(c.lead_id, c.last_inbound_at, c.id);
  }
  for (const c of d.chats) {
    if (c.lead_id && c.respondido) jaRespondidos.add(c.lead_id);
    if (c.lead_id && c.status !== "closed" && (c.unread_agent ?? 0) > 0 && c.last_message_at) {
      marcarEspera(c.lead_id, c.last_message_at);
    }
  }

  const vencida = new Map<string, { desde: string; texto: string }>();
  for (const t of d.tarefas) {
    if (Date.parse(t.scheduled_for) > agora) continue;
    const atual = vencida.get(t.lead_id);
    if (!atual || antes(t.scheduled_for, atual.desde) < 0) vencida.set(t.lead_id, { desde: t.scheduled_for, texto: t.body });
  }

  const entrada = etapaDeEntrada(d.etapas)?.id ?? null;
  const fila: ItemDaFila<L>[] = [];
  for (const lead of d.leads) {
    if (lead.status === "archived") continue;
    const conversaId = conversaDoLead.get(lead.id);
    const espera = esperando.get(lead.id);
    const tarefa = vencida.get(lead.id);
    if (espera) {
      fila.push({ lead, motivo: "esperando", desde: espera.desde, conversaId: espera.conversaId });
    } else if (tarefa) {
      fila.push({ lead, motivo: "tarefa", desde: tarefa.desde, tarefa: tarefa.texto, conversaId });
    } else if (
      (!lead.stage_id || lead.stage_id === entrada) &&
      !d.comContato.has(lead.id) &&
      !jaRespondidos.has(lead.id)
    ) {
      fila.push({ lead, motivo: "sem_contato", desde: lead.created_at, conversaId });
    }
  }

  const peso: Record<Motivo, number> = { esperando: 0, tarefa: 1, sem_contato: 2 };
  return fila.sort((a, b) => {
    if (a.motivo !== b.motivo) return peso[a.motivo] - peso[b.motivo];
    // Espera e tarefa: quem aguarda há mais tempo vem primeiro. Sem contato: a pessoa escolhe.
    const sentido = a.motivo === "sem_contato" && ordem === "recentes" ? -1 : 1;
    return sentido * antes(a.desde, b.desde) || a.lead.id.localeCompare(b.lead.id);
  });
}

export function filtrarPorDono<L extends LeadDaFila>(
  fila: ItemDaFila<L>[],
  dono: "todos" | "meus" | "sem",
  usuarioId: string | null,
): ItemDaFila<L>[] {
  if (dono === "sem") return fila.filter((i) => !i.lead.assigned_to);
  if (dono === "meus") return fila.filter((i) => !!usuarioId && i.lead.assigned_to === usuarioId);
  return fila;
}
