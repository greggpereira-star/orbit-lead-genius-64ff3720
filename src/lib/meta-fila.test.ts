import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { guardarEventos, recuperarEventosParados, reservarEvento } from "./meta-fila.server";
import { processMetaLeadEvent } from "./meta-lead-processor.server";

type Op = { tabela: string; op: string; args: unknown[] };

/** Cliente falso: `responder` decide o retorno olhando a tabela e as operações encadeadas. */
function adminFalso(responder: (tabela: string, ops: Op[]) => { data?: unknown; error?: unknown }) {
  const todas: Op[] = [];
  const from = (tabela: string) => {
    const minhas: Op[] = [];
    const b: Record<string, unknown> = {};
    for (const op of ["select", "eq", "in", "or", "order", "limit", "update", "upsert", "insert"]) {
      b[op] = (...args: unknown[]) => {
        const o = { tabela, op, args };
        minhas.push(o);
        todas.push(o);
        return b;
      };
    }
    const fim = () => Promise.resolve({ data: null, error: null, ...responder(tabela, minhas) });
    b.maybeSingle = fim;
    b.then = (ok: (v: unknown) => unknown) => fim().then(ok);
    return b;
  };
  return { admin: { from }, todas };
}

const mudanca = { field: "leadgen", value: { leadgen_id: "L1", page_id: "P1", form_id: "F1", created_time: 1_790_000_000 } };

describe("guardar antes de confirmar", () => {
  it("grava como received, com a empresa da página, sem rebaixar o que já existe", async () => {
    const { admin, todas } = adminFalso((t) => (t === "meta_lead_pages" ? { data: [{ page_id: "P1", company_id: "C1" }] } : {}));
    expect(await guardarEventos(admin, [mudanca])).toBe(true);
    const gravacao = todas.find((o) => o.op === "upsert")!;
    expect(gravacao.args[0]).toEqual([
      expect.objectContaining({ leadgen_id: "L1", page_id: "P1", company_id: "C1", status: "received", raw_payload: mudanca }),
    ]);
    expect(gravacao.args[1]).toEqual({ onConflict: "leadgen_id", ignoreDuplicates: true });
  });
  it("não conseguiu gravar: avisa quem chamou", async () => {
    const { admin } = adminFalso((t) => (t === "meta_lead_events" ? { error: { message: "banco fora" } } : { data: [] }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await guardarEventos(admin, [mudanca])).toBe(false);
  });
  it("reserva só o que não terminou nem está em andamento", async () => {
    const { admin, todas } = adminFalso(() => ({ data: [] }));
    expect(await reservarEvento(admin, "L1")).toBe(false);
    expect(todas.find((o) => o.op === "in")?.args).toEqual(["status", ["received", "failed", "skipped"]]);
  });
});

describe("retomada do que ficou parado", () => {
  it("procura recebidos há mais de 2 min e processamentos parados há mais de 10", async () => {
    const { admin, todas } = adminFalso(() => ({ data: [] }));
    await recuperarEventosParados(admin, new Date("2026-10-16T12:00:00Z"));
    expect(todas.find((o) => o.op === "or")?.args[0]).toBe(
      "and(status.eq.received,received_at.lt.2026-10-16T11:58:00.000Z),and(status.eq.processing,updated_at.lt.2026-10-16T11:50:00.000Z)",
    );
  });
  it("se outro já mexeu na linha, não processa", async () => {
    const parado = { id: "e1", leadgen_id: "L1", page_id: "P1", status: "received", updated_at: "x", received_at: "2026-10-16T11:00:00Z", raw_payload: {} };
    const { admin, todas } = adminFalso((_t, ops) => (ops.some((o) => o.op === "update") ? { data: [] } : { data: [parado] }));
    expect(await recuperarEventosParados(admin)).toEqual({ retomados: 0, falharam: 0 });
    expect(todas.some((o) => o.tabela === "leads")).toBe(false);
  });
});

describe("processador", () => {
  const entrada = { leadgenId: "L1", pageId: "P1", rawPayload: {} };
  it("erro ao consultar a página vira 'failed', e não 'página desconectada'", async () => {
    const { admin, todas } = adminFalso((t) => (t === "meta_lead_pages" ? { error: { message: "timeout" } } : {}));
    const r = await processMetaLeadEvent(admin, entrada);
    expect(r.status).toBe("failed");
    expect(todas.find((o) => o.tabela === "meta_lead_events" && o.op === "insert")?.args[0]).toMatchObject({ status: "failed" });
  });
  it("lead que já entrou não é criado de novo; o evento fecha como processado", async () => {
    const { admin, todas } = adminFalso((t) =>
      t === "meta_lead_pages" ? { data: { company_id: "C1", page_access_token: "tok" } } : t === "leads" ? { data: { id: "LEAD" } } : {},
    );
    expect(await processMetaLeadEvent(admin, entrada)).toEqual({ status: "skipped", leadId: "LEAD" });
    expect(todas.some((o) => o.tabela === "leads" && o.op === "insert")).toBe(false);
    expect(todas.find((o) => o.tabela === "meta_lead_events" && o.op === "insert")?.args[0]).toMatchObject({ status: "processed", lead_id: "LEAD" });
  });
});

const banco = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return banco.admin;
  },
}));

describe("webhook da Meta", () => {
  const SEGREDO = "segredo-de-teste";
  beforeEach(() => {
    process.env.META_APP_SECRET = SEGREDO;
  });
  async function receber(corpo: unknown) {
    const { Route } = await import("@/routes/api/public/meta-webhook");
    const texto = JSON.stringify(corpo);
    const assinatura = "sha256=" + createHmac("sha256", SEGREDO).update(texto).digest("hex");
    const post = (Route.options as any).server.handlers.POST as (a: { request: Request }) => Promise<Response>;
    return post({ request: new Request("http://x/api/public/meta-webhook", { method: "POST", body: texto, headers: { "x-hub-signature-256": assinatura } }) });
  }
  const aviso = { object: "page", entry: [{ id: "P1", time: 1, changes: [mudanca] }] };

  it("sem gravar, responde 500 para a Meta reenviar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    banco.admin = adminFalso((t) => (t === "meta_lead_events" ? { error: { message: "banco fora" } } : { data: [] })).admin;
    expect((await receber(aviso)).status).toBe(500);
  });
  it("responde 200 com o evento já gravado", async () => {
    const falso = adminFalso(() => ({ data: [] }));
    banco.admin = falso.admin;
    expect((await receber(aviso)).status).toBe(200);
    expect(falso.todas.some((o) => o.op === "upsert")).toBe(true);
  });
  it("aviso sem lead (outro campo ou sem id) é confirmado sem gravar", async () => {
    const falso = adminFalso(() => ({ data: [] }));
    banco.admin = falso.admin;
    const r = await receber({ object: "page", entry: [{ changes: [{ field: "feed", value: {} }, { field: "leadgen", value: {} }] }] });
    expect(r.status).toBe(200);
    expect(falso.todas).toHaveLength(0);
  });
});
