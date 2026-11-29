import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { contarEventosComFalha, contarLeadsPorFormulario, contarLeadsRecebidos } from "./meta-contagem.server";

function adminFalso(respostas: Record<string, { count: number | null; error: unknown }>) {
  const consultas: Array<{ selecao: unknown[]; filtros: unknown[][] }> = [];
  const from = () => {
    const consulta = { selecao: [] as unknown[], filtros: [] as unknown[][] };
    consultas.push(consulta);
    const cadeia: Record<string, unknown> = {
      select: (...a: unknown[]) => {
        consulta.selecao = a;
        return cadeia;
      },
      eq: (c: string, v: unknown) => {
        consulta.filtros.push(["eq", c, v]);
        return cadeia;
      },
      neq: (c: string, v: unknown) => {
        consulta.filtros.push(["neq", c, v]);
        const form = consulta.filtros.find((f) => f[1] === "metadata->>meta_form_id")?.[2] as string;
        return Promise.resolve(respostas[form]);
      },
    };
    return cadeia;
  };
  return { admin: { from }, consultas };
}

describe("leads por formulário", () => {
  it("conta no banco, só da empresa e sem arquivados", async () => {
    const { admin, consultas } = adminFalso({ F1: { count: 1357, error: null }, F2: { count: 0, error: null } });
    const r = await contarLeadsPorFormulario(admin, "C1", ["F1", "F2"]);
    expect([...r]).toEqual([["F1", 1357], ["F2", 0]]);
    expect(consultas[0].selecao).toEqual(["id", { count: "exact", head: true }]);
    expect(consultas[0].filtros).toEqual([
      ["eq", "company_id", "C1"],
      ["eq", "metadata->>meta_form_id", "F1"],
      ["neq", "status", "archived"],
    ]);
  });
  it("falha na contagem vira 'não sei', não zero", async () => {
    const { admin } = adminFalso({ F1: { count: null, error: { message: "x" } } });
    expect((await contarLeadsPorFormulario(admin, "C1", ["F1"])).get("F1")).toBeNull();
  });
  it("a tela mostra a contagem do sistema, e não a coluna que nunca é preenchida", () => {
    const tela = readFileSync("src/routes/_app.integrations.meta.tsx", "utf8");
    expect(tela).toContain('{f.leads_no_sistema ?? "—"}');
    expect(tela).not.toContain("f.leads_count");
  });
});

describe("leads recebidos (topo da tela)", () => {
  function admin(resposta: { count: number | null; error: unknown }) {
    const chamadas: unknown[][] = [];
    const cadeia = {
      select: (...a: unknown[]) => (chamadas.push(["select", ...a]), cadeia),
      eq: (c: string, v: unknown) => {
        chamadas.push(["eq", c, v]);
        // A consulta termina no segundo filtro.
        return chamadas.length === 3 ? Promise.resolve(resposta) : cadeia;
      },
    };
    return { admin: { from: (t: string) => (chamadas.length = 0, expect(t).toBe("meta_lead_events"), cadeia) }, chamadas };
  }
  it("conta no banco todos os eventos processados da empresa, sem teto", async () => {
    const a = admin({ count: 1787, error: null });
    expect(await contarLeadsRecebidos(a.admin, "C1")).toBe(1787);
    expect(a.chamadas).toEqual([
      ["select", "id", { count: "exact", head: true }],
      ["eq", "company_id", "C1"],
      ["eq", "status", "processed"],
    ]);
  });
  it("as falhas também são contadas no banco, só as 'failed'", async () => {
    const a = admin({ count: 1, error: null });
    expect(await contarEventosComFalha(a.admin, "C1")).toBe(1);
    expect(a.chamadas.at(-1)).toEqual(["eq", "status", "failed"]);
  });
  it("o aviso de falha usa o total do banco", () => {
    const tela = readFileSync("src/routes/_app.integrations.meta.tsx", "utf8");
    expect(tela).toContain("failedEvents: data?.eventosComFalha ??");
  });
  it("falha na contagem vira 'não sei', não zero", async () => {
    expect(await contarLeadsRecebidos(admin({ count: null, error: { message: "x" } }).admin, "C1")).toBeNull();
  });
  it("a tela mostra o total, e não a contagem da amostra de eventos", () => {
    const tela = readFileSync("src/routes/_app.integrations.meta.tsx", "utf8");
    expect(tela).toContain('{data?.leadsRecebidos ?? "—"}');
    expect(tela).not.toContain("leadsReceived");
  });
});
