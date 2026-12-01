import { supabase } from "@/integrations/supabase/client";
import { MENSAGEM_SEM_PERMISSAO } from "@/lib/erroDePermissao";
import { ACOES } from "@/modules/automation/services/automationService";
import { efeitosDaMudanca, emLotes, emParalelo, type Efeitos, type MapaDeConversao, type RegraDeEtapa } from "../lib/lote";
import type { LeadRow } from "./leadService";
import { moveLeadToStage, newLeadBoardOrder, type Stage } from "./stageService";

/* eslint-disable @typescript-eslint/no-explicit-any */

const rotuloDaAcao = (a: string) => (ACOES.find((x) => x.valor === a)?.rotulo ?? a).toLowerCase();

/** O que o sistema faz sozinho quando um lead entra nesta etapa. */
export async function consultarEfeitos(companyId: string, etapa: Stage, quantos: number): Promise<Efeitos> {
  const banco = supabase as any;
  const [mapa, regras, webhooks] = await Promise.all([
    banco.from("stage_conversion_mappings").select("meta_event_name, google_conversion_action, whatsapp_label, crm_tag")
      .eq("company_id", companyId).eq("stage_id", etapa.id).eq("is_active", true).limit(1),
    banco.from("automation_rules").select("name, conditions, actions:automation_actions(action_type)")
      .eq("company_id", companyId).eq("trigger_event", "stage_changed").eq("is_active", true),
    banco.from("webhook_endpoints").select("id, eventos").eq("company_id", companyId).eq("ativo", true),
  ]);
  // Sem saber o que dispara, não dá para pedir confirmação honesta: a falha interrompe.
  if (mapa.error) throw new Error(mapa.error.message);
  if (regras.error) throw new Error(regras.error.message);
  const regrasLidas: RegraDeEtapa[] = (regras.data ?? []).map((r: any) => ({
    nome: r.name,
    condicoes: Array.isArray(r.conditions) ? r.conditions : [],
    acoes: (r.actions ?? []).map((a: any) => a.action_type),
  }));
  return efeitosDaMudanca({
    quantos,
    etapa,
    mapa: (mapa.data?.[0] ?? null) as MapaDeConversao | null,
    regras: regrasLidas,
    webhooks: webhooks.error
      ? null
      : (webhooks.data ?? []).filter((w: any) => (w.eventos ?? []).includes("lead.stage_changed")).length,
    rotuloDaAcao,
  });
}

/**
 * Move vários leads. Cada um passa por `moveLeadToStage`, o único ponto de escrita de etapa,
 * para o histórico, o motivo da perda e a venda saírem iguais aos de um movimento avulso.
 * Entram no topo da coluna, na ordem em que foram passados.
 */
export async function moverEmLote(entrada: {
  leads: LeadRow[];
  destino: Stage;
  stages: Stage[];
  lossReasonId?: string | null;
  lostNotes?: string | null;
  aoAndar?: (feitos: number) => void;
}) {
  const topo = newLeadBoardOrder();
  const nomes = new Map(entrada.stages.map((s) => [s.id, s.name]));
  return emParalelo(
    entrada.leads,
    4,
    (lead, i) =>
      moveLeadToStage({
        leadId: lead.id,
        stageId: entrada.destino.id,
        boardOrder: topo + i,
        fromStageName: nomes.get((lead as { stage_id?: string | null }).stage_id ?? "") ?? null,
        toStageName: entrada.destino.name,
        lossReasonId: entrada.lossReasonId ?? null,
        lostNotes: entrada.lostNotes ?? null,
        stages: entrada.stages,
        aguardarVenda: true,
      }),
    entrada.aoAndar,
  );
}

/** Atribui (ou tira o responsável de) vários leads. Devolve quantos o banco aceitou. */
export async function atribuirEmLote(entrada: { leadIds: string[]; companyId: string; userId: string | null }): Promise<number> {
  let total = 0;
  for (const ids of emLotes(entrada.leadIds, 100)) {
    const { data, error } = await (supabase as any)
      .from("leads")
      .update({ assigned_to: entrada.userId, updated_at: new Date().toISOString() })
      .in("id", ids)
      .eq("company_id", entrada.companyId)
      .select("id");
    if (error) throw new Error(total ? `${error.message} (${total} já atribuídos)` : error.message);
    total += data?.length ?? 0;
  }
  // O RLS que barra o UPDATE não dá erro: devolve zero linhas.
  if (!total && entrada.leadIds.length) throw new Error(MENSAGEM_SEM_PERMISSAO);
  return total;
}
