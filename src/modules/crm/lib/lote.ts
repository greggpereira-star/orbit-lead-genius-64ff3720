/**
 * Regras das ações em lote sobre leads.
 *
 * Mudar de etapa não é só mudar uma coluna: o banco enfileira automações (inclusive mensagem no
 * WhatsApp), conversões para Meta e Google e webhooks. Em um lead isso é o esperado; em centenas,
 * precisa ser dito antes.
 */

export function emLotes<T>(itens: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho));
  return lotes;
}

/** Executa com no máximo `limite` pedidos ao mesmo tempo. Uma falha não interrompe as demais. */
export async function emParalelo<T>(
  itens: T[],
  limite: number,
  tarefa: (item: T, indice: number) => Promise<void>,
  aoAndar?: (feitos: number) => void,
): Promise<{ ok: T[]; falhas: { item: T; erro: Error }[] }> {
  const ok: T[] = [];
  const falhas: { item: T; erro: Error }[] = [];
  let proximo = 0;
  let feitos = 0;
  const operario = async () => {
    while (proximo < itens.length) {
      const i = proximo++;
      try {
        await tarefa(itens[i], i);
        ok.push(itens[i]);
      } catch (e) {
        falhas.push({ item: itens[i], erro: e instanceof Error ? e : new Error(String(e)) });
      }
      aoAndar?.(++feitos);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, operario));
  return { ok, falhas };
}

export interface RegraDeEtapa {
  nome: string;
  condicoes: { campo?: string; operador?: string; valor?: unknown }[];
  acoes: string[];
}

export interface MapaDeConversao {
  meta_event_name: string | null;
  google_conversion_action: string | null;
  whatsapp_label: string | null;
  crm_tag?: string | null;
}

export interface Efeitos {
  linhas: string[];
  /** Alguma automação pode mandar mensagem a cliente. */
  enviaMensagem: boolean;
  /** Há efeito fora do sistema: pede confirmação marcada. */
  precisaDeCiencia: boolean;
}

const ACOES_QUE_FALAM_COM_O_CLIENTE = ["enviar_whatsapp", "enviar_template", "avaliar_atendimento"];

/**
 * A regra só sai da lista quando é certo que não vale para o destino: condição "etapa igual a
 * outra". Qualquer outra condição depende do lead, e quem decide é o banco.
 */
export function regrasQuePodemDisparar(regras: RegraDeEtapa[], etapa: string): RegraDeEtapa[] {
  return regras.filter(
    (r) =>
      r.acoes.length > 0 &&
      !r.condicoes.some((c) => c.campo === "etapa" && c.operador === "igual" && String(c.valor) !== etapa),
  );
}

export function efeitosDaMudanca(entrada: {
  quantos: number;
  etapa: { name: string; kind: string };
  mapa: MapaDeConversao | null;
  regras: RegraDeEtapa[];
  /** `null` quando quem está logado não pode ver os webhooks. */
  webhooks: number | null;
  rotuloDaAcao: (acao: string) => string;
}): Efeitos {
  const { quantos, etapa, mapa, webhooks, rotuloDaAcao } = entrada;
  const linhas: string[] = [];
  const regras = regrasQuePodemDisparar(entrada.regras, etapa.name);
  for (const r of regras) {
    linhas.push(`Automação “${r.nome}” pode rodar para cada lead: ${r.acoes.map(rotuloDaAcao).join(", ")}.`);
  }
  if (mapa?.meta_event_name) linhas.push(`Envia o evento “${mapa.meta_event_name}” à Meta para cada lead.`);
  if (mapa?.google_conversion_action) linhas.push("Envia conversão ao Google Ads para cada lead.");
  if (mapa?.whatsapp_label) linhas.push(`Aplica a etiqueta “${mapa.whatsapp_label}” no WhatsApp.`);
  if (etapa.kind === "won") linhas.push("Etapa de ganho: registra venda no Google Ads quando a integração estiver configurada.");
  if (webhooks) linhas.push(`Avisa ${webhooks === 1 ? "1 sistema externo" : `${webhooks} sistemas externos`} (webhook).`);
  const enviaMensagem = regras.some((r) => r.acoes.some((a) => ACOES_QUE_FALAM_COM_O_CLIENTE.includes(a)));
  return { linhas, enviaMensagem, precisaDeCiencia: linhas.length > 0 && quantos > 0 };
}
