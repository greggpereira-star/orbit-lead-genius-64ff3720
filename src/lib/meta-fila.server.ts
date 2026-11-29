/**
 * Leads da Meta guardados antes da resposta ao webhook.
 *
 * O webhook respondia 200 e só então processava: uma queda no meio perdia o lead
 * sem deixar linha nenhuma, e a Meta não reenvia o que foi confirmado. Agora o
 * evento é gravado como `received` primeiro; quem processa o reserva
 * (`processing`) e o que ficar parado é retomado pelo agendador.
 */
import { dataDoPreenchimento } from "./meta-data-do-preenchimento";
import { processMetaLeadEvent } from "./meta-lead-processor.server";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface MudancaDeLead {
  field: string;
  value: {
    leadgen_id: string;
    page_id: string;
    form_id?: string;
    ad_id?: string;
    created_time?: number;
  };
}

export interface EventoGuardado {
  leadgen_id: string;
  page_id: string;
  form_id: string | null;
  ad_id: string | null;
  raw_payload: unknown;
  received_at: string;
}

/** Tempo sem andamento a partir do qual o agendador retoma o evento. */
export const RECEBIDO_PARADO_MS = 2 * 60_000;
export const PROCESSANDO_PARADO_MS = 10 * 60_000;
const LOTE = 20;

/** `false` quando não deu para gravar: aí o webhook tem de pedir reenvio. */
export async function guardarEventos(admin: any, mudancas: MudancaDeLead[]): Promise<boolean> {
  const paginas = [...new Set(mudancas.map((m) => m.value.page_id))];
  // Só para a empresa enxergar o evento; se a consulta falhar, grava assim mesmo.
  const { data: donas } = await admin
    .from("meta_lead_pages")
    .select("page_id, company_id")
    .in("page_id", paginas);
  const empresaDa = new Map<string, string>(
    ((donas ?? []) as Array<{ page_id: string; company_id: string }>).map((p) => [p.page_id, p.company_id]),
  );
  const { error } = await admin.from("meta_lead_events").upsert(
    mudancas.map((m) => ({
      leadgen_id: m.value.leadgen_id,
      page_id: m.value.page_id,
      form_id: m.value.form_id ?? null,
      ad_id: m.value.ad_id ?? null,
      company_id: empresaDa.get(m.value.page_id) ?? null,
      raw_payload: m,
      status: "received",
    })),
    // Reentrega da Meta não pode rebaixar um evento já processado.
    { onConflict: "leadgen_id", ignoreDuplicates: true },
  );
  if (error) {
    console.error(JSON.stringify({ scope: "meta-webhook", msg: "evento_nao_gravado", erro: error.message }));
    return false;
  }
  return true;
}

/** Reserva o evento para um único processamento. `false` = outro já pegou ou já terminou. */
export async function reservarEvento(admin: any, leadgenId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("meta_lead_events")
    .update({ status: "processing" })
    .eq("leadgen_id", leadgenId)
    .in("status", ["received", "failed", "skipped"])
    .select("id");
  return !error && Array.isArray(data) && data.length > 0;
}

export function processarEvento(admin: any, ev: EventoGuardado) {
  return processMetaLeadEvent(admin, {
    leadgenId: ev.leadgen_id,
    pageId: ev.page_id,
    formId: ev.form_id ?? undefined,
    adId: ev.ad_id ?? undefined,
    createdTime: dataDoPreenchimento(ev.raw_payload, ev.received_at),
    rawPayload: ev.raw_payload,
  });
}

/** Retoma o que ficou parado. Chamado pelo agendador de automação, a cada minuto. */
export async function recuperarEventosParados(admin: any, agora: Date = new Date()) {
  const antes = (ms: number) => new Date(agora.getTime() - ms).toISOString();
  const { data, error } = await admin
    .from("meta_lead_events")
    .select("id, leadgen_id, page_id, form_id, ad_id, raw_payload, received_at, status, updated_at")
    .or(
      `and(status.eq.received,received_at.lt.${antes(RECEBIDO_PARADO_MS)}),` +
        `and(status.eq.processing,updated_at.lt.${antes(PROCESSANDO_PARADO_MS)})`,
    )
    .order("received_at", { ascending: true })
    .limit(LOTE);
  if (error) throw new Error(error.message);

  const saida = { retomados: 0, falharam: 0 };
  for (const ev of (data ?? []) as Array<EventoGuardado & { id: string; status: string; updated_at: string }>) {
    // Só segue quem conseguir mexer na linha como ela foi lida.
    const { data: meu } = await admin
      .from("meta_lead_events")
      .update({ status: "processing" })
      .eq("id", ev.id)
      .eq("status", ev.status)
      .eq("updated_at", ev.updated_at)
      .select("id");
    if (!meu?.length) continue;
    try {
      const r = await processarEvento(admin, ev);
      if (r.status === "failed") saida.falharam += 1;
      else saida.retomados += 1;
    } catch (err) {
      saida.falharam += 1;
      console.error(JSON.stringify({ scope: "meta-fila", msg: "retomada_falhou", erro: String(err) }));
    }
  }
  return saida;
}
