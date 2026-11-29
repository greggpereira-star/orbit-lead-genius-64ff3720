/**
 * Leads da Meta guardados antes da resposta ao webhook.
 *
 * O webhook respondia 200 e só então processava: uma queda no meio perdia o lead
 * sem deixar linha nenhuma, e a Meta não reenvia o que foi confirmado. Agora o
 * evento é gravado como `received` primeiro; quem processa o reserva
 * (`processing`) e o que ficar parado é retomado pelo agendador. O que FALHA é
 * repetido com espera crescente; depois disso fica para o botão da tela.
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

export const MAX_TENTATIVAS_META = 5;
/** Falha mais velha que isto não é repetida sozinha: entraria como lead novo e dispararia mensagem. */
export const IDADE_MAXIMA_MS = 48 * 60 * 60_000;
/** Espera depois de cada tentativa, em minutos. */
export const ESPERAS_MIN = [5, 15, 60, 240, 720];

export async function repetirEventosFalhos(admin: any, agora: Date = new Date()) {
  const saida = { repetidos: 0, recuperados: 0 };
  const { data, error } = await admin
    .from("meta_lead_events")
    .select("id, company_id, leadgen_id, page_id, form_id, ad_id, raw_payload, received_at, attempts")
    .eq("status", "failed")
    .lt("attempts", MAX_TENTATIVAS_META)
    .gt("received_at", new Date(agora.getTime() - IDADE_MAXIMA_MS).toISOString())
    .or(`next_attempt_at.is.null,next_attempt_at.lte.${agora.toISOString()}`)
    .order("received_at", { ascending: true })
    .limit(LOTE);
  if (error) throw new Error(error.message);
  const falhos = (data ?? []) as Array<EventoGuardado & { id: string; company_id: string | null; attempts: number }>;
  if (!falhos.length) return saida;

  // Com o acesso derrubado, repetir só gasta as tentativas: espera a reconexão.
  const { data: derrubadas } = await admin
    .from("meta_lead_connections")
    .select("company_id")
    .eq("status", "revoked");
  const semAcesso = new Set(((derrubadas ?? []) as Array<{ company_id: string }>).map((c) => c.company_id));

  for (const ev of falhos) {
    if (ev.company_id && semAcesso.has(ev.company_id)) continue;
    const espera = ESPERAS_MIN[Math.min(ev.attempts, ESPERAS_MIN.length - 1)];
    const { data: meu } = await admin
      .from("meta_lead_events")
      .update({
        status: "processing",
        attempts: ev.attempts + 1,
        next_attempt_at: new Date(agora.getTime() + espera * 60_000).toISOString(),
      })
      .eq("id", ev.id)
      .eq("status", "failed")
      .eq("attempts", ev.attempts)
      .select("id");
    if (!meu?.length) continue;
    saida.repetidos += 1;
    try {
      const r = await processarEvento(admin, ev);
      if (r.status === "processed") saida.recuperados += 1;
    } catch (err) {
      console.error(JSON.stringify({ scope: "meta-fila", msg: "repeticao_falhou", erro: String(err) }));
    }
  }
  return saida;
}
