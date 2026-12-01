import { supabase } from "@/integrations/supabase/client";
import { emLotes } from "../lib/lote";
import type { DadosDaFila } from "../lib/filaDeAtendimento";
import { listLeads, type LeadRow } from "./leadService";
import { listStages } from "./stageService";

/* eslint-disable @typescript-eslint/no-explicit-any */

const POR_PEDIDO = 1000;

/** Lê tudo, de mil em mil: a API corta em mil sem avisar. */
async function todas<T>(consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += POR_PEDIDO) {
    const { data, error } = await consulta(de, de + POR_PEDIDO - 1);
    if (error) throw new Error(error.message);
    linhas.push(...(data ?? []));
    if ((data?.length ?? 0) < POR_PEDIDO) return linhas;
  }
}

export async function carregarFila(companyId: string): Promise<DadosDaFila<LeadRow>> {
  const banco = supabase as any;
  const doTipo = (tabela: string, colunas: string) => banco.from(tabela).select(colunas).eq("company_id", companyId);
  const [leads, etapas, contatos, conversas, chats, tarefas] = await Promise.all([
    listLeads(companyId),
    listStages(companyId),
    todas<{ lead_id: string }>((de, ate) => doTipo("lead_contacts", "lead_id").order("id").range(de, ate)),
    todas<any>((de, ate) => doTipo("wa_conversations", "id, lead_id, status, last_inbound_at").not("lead_id", "is", null).order("id").range(de, ate)),
    todas<any>((de, ate) => doTipo("chat_conversations", "id, lead_id, status, unread_agent, last_message_at").not("lead_id", "is", null).order("id").range(de, ate)),
    todas<any>((de, ate) =>
      doTipo("lead_notes", "lead_id, body, scheduled_for").not("scheduled_for", "is", null).eq("done", false)
        .lte("scheduled_for", new Date().toISOString()).order("id").range(de, ate)),
  ]);

  const respostaDaEquipe = new Map<string, string>();
  for (const ids of emLotes<string>(conversas.map((c: { id: string }) => c.id), 100)) {
    const mensagens = await todas<{ conversation_id: string; provider_ts: string | null; created_at: string }>((de, ate) =>
      doTipo("wa_messages", "conversation_id, provider_ts, created_at").in("conversation_id", ids)
        .eq("direction", "outbound").in("origin", ["agent", "app_echo", "history"]).neq("status", "failed").order("id").range(de, ate));
    for (const m of mensagens) {
      const quando = m.provider_ts ?? m.created_at;
      const atual = respostaDaEquipe.get(m.conversation_id);
      if (!atual || Date.parse(quando) > Date.parse(atual)) respostaDaEquipe.set(m.conversation_id, quando);
    }
  }

  // Chat do site: quem já recebeu resposta de uma pessoa não está "sem contato".
  const respondidosNoChat = new Set<string>();
  for (const ids of emLotes<string>(chats.map((c: { id: string }) => c.id), 100)) {
    const mensagens = await todas<{ conversation_id: string }>((de, ate) =>
      doTipo("chat_messages", "conversation_id").in("conversation_id", ids).eq("sender_type", "agent").order("id").range(de, ate));
    for (const m of mensagens) respondidosNoChat.add(m.conversation_id);
  }

  return {
    leads,
    etapas,
    comContato: new Set(contatos.map((c) => c.lead_id)),
    conversas,
    respostaDaEquipe,
    chats: chats.map((c: any) => ({ ...c, respondido: respondidosNoChat.has(c.id) })),
    tarefas,
  };
}
