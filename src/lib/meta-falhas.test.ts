import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { destinoDoAviso } from "@/modules/avisos/avisos";
import { avisarFalhaDeLead, textoDoErro } from "./meta-falha.server";
import { MAX_TENTATIVAS_META, repetirEventosFalhos } from "./meta-fila.server";
import { MetaGraphError } from "./meta-graph.server";
import { processMetaLeadEvent } from "./meta-lead-processor.server";

type Op = { tabela: string; op: string; args: unknown[] };
function adminFalso(responder: (tabela: string, ops: Op[]) => { data?: unknown; error?: unknown }) {
  const todas: Op[] = [];
  const from = (tabela: string) => {
    const minhas: Op[] = [];
    const b: Record<string, unknown> = {};
    for (const op of ["select", "eq", "in", "or", "lt", "gt", "order", "limit", "update", "upsert", "insert", "single"]) {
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
  return { admin: { from, functions: { invoke: async () => ({}) } }, todas };
}
const avisos = (todas: Op[]) => todas.filter((o) => o.tabela === "team_notifications").map((o) => o.args[0] as Array<Record<string, string>>);

describe("motivo da falha", () => {
  it("erro do banco vira texto legível, nunca [object Object]", () => {
    expect(textoDoErro({ message: "violates check constraint", code: "23514" })).toBe("violates check constraint · código 23514");
    expect(textoDoErro({ estranho: 1 })).toBe('{"estranho":1}');
    expect(textoDoErro(new Error("x"))).toBe("x");
  });
  it("falha ao gravar: o evento guarda o motivo e dono e administrador são avisados", async () => {
    const { admin, todas } = adminFalso((t, ops) => {
      if (t === "meta_lead_pages") return { data: { company_id: "C1", page_access_token: "tok" } };
      if (t === "leads" && ops.some((o) => o.op === "insert")) return { error: { message: "gatilho quebrado" } };
      if (t === "memberships") return { data: [{ user_id: "dono", role: "owner" }] };
      return {};
    });
    const r = await processMetaLeadEvent(admin as never, {
      leadgenId: "L1",
      pageId: "P1",
      rawPayload: {},
      hydratedLead: { id: "L1", field_data: [] } as never,
    });
    expect(r).toMatchObject({ status: "failed", error: "Falha ao gravar o lead: gatilho quebrado" });
    const [aviso] = avisos(todas);
    expect(aviso).toHaveLength(1);
    expect(aviso[0]).toMatchObject({ user_id: "dono", title: "Há lead da Meta que não entrou" });
    expect(aviso[0].dedup_key).toMatch(/^meta-falha:C1:\d{4}-\d{2}-\d{2}$/);
  });
  it("acesso derrubado: marca a conexão e avisa para reconectar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { admin, todas } = adminFalso((t) => (t === "memberships" ? { data: [{ user_id: "dono" }] } : {}));
    await avisarFalhaDeLead(admin, "C1", new MetaGraphError("expirado", 401, { code: 190 } as never));
    expect(todas.find((o) => o.tabela === "meta_lead_connections" && o.op === "update")?.args[0]).toMatchObject({ status: "revoked" });
    expect(avisos(todas)[0][0].title).toBe("A Meta desconectou");
  });
  it("não conseguir avisar não lança", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const admin = { from: () => { throw new Error("banco fora"); } };
    await expect(avisarFalhaDeLead(admin, "C1", new Error("x"))).resolves.toBeUndefined();
  });
  it("o clique no aviso leva à tela da Meta", () => {
    expect(destinoDoAviso({ conversation_id: null, lead_id: null, dedup_key: "meta-falha:C1:2026-11-29" })).toEqual({ tipo: "meta" });
  });
});

describe("repetição das falhas", () => {
  const agora = new Date("2026-11-29T12:00:00Z");
  const falho = { id: "e1", company_id: "C1", leadgen_id: "L1", page_id: "P1", attempts: 1, received_at: "2026-11-29T11:00:00Z", raw_payload: {} };

  it("só pega falha recente, com tentativa sobrando e fora da espera", async () => {
    const { admin, todas } = adminFalso(() => ({ data: [] }));
    await repetirEventosFalhos(admin, agora);
    expect(todas.find((o) => o.op === "lt")?.args).toEqual(["attempts", MAX_TENTATIVAS_META]);
    expect(todas.find((o) => o.op === "gt")?.args).toEqual(["received_at", "2026-11-27T12:00:00.000Z"]);
    expect(todas.find((o) => o.op === "or")?.args[0]).toContain("next_attempt_at.lte.2026-11-29T12:00:00.000Z");
  });
  it("conta a tentativa e agenda a próxima antes de processar", async () => {
    const { admin, todas } = adminFalso((t, ops) => {
      if (t !== "meta_lead_events") return {};
      return ops.some((o) => o.op === "update") ? { data: [] } : { data: [falho] };
    });
    await repetirEventosFalhos(admin, agora);
    expect(todas.find((o) => o.op === "update")?.args[0]).toEqual({
      status: "processing",
      attempts: 2,
      next_attempt_at: "2026-11-29T12:15:00.000Z",
    });
  });
  it("empresa desconectada espera a reconexão", async () => {
    const { admin, todas } = adminFalso((t) =>
      t === "meta_lead_connections" ? { data: [{ company_id: "C1" }] } : { data: [falho] },
    );
    expect(await repetirEventosFalhos(admin, agora)).toEqual({ repetidos: 0, recuperados: 0 });
    expect(todas.some((o) => o.op === "update")).toBe(false);
  });
});

describe("agendamento", () => {
  const rota = readFileSync("src/routes/api/public/cron/automation-dispatch.ts", "utf8");
  it("o agendador de cada minuto repete as falhas da Meta e os avisos do WhatsApp", () => {
    expect(rota).toContain("repetirEventosFalhos(admin)");
    expect(rota).toContain("processarPendentes(admin, { limite: 20, paradosHaMs: 2 * 60_000 })");
  });
  it("as colunas da repetição entram por migração", () => {
    const sql = readFileSync("supabase/migrations/20261129240000_repetir_falhas_da_meta.sql", "utf8");
    expect(sql).toContain("add column if not exists attempts integer not null default 0");
    expect(sql).toContain("add column if not exists next_attempt_at timestamptz");
  });
});
