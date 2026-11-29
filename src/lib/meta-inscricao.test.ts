import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const listPageSubscribedApps = vi.fn();
vi.mock("./meta-graph.server", () => ({
  listPageSubscribedApps: (...a: unknown[]) => listPageSubscribedApps(...a),
}));

import { conferirInscricao } from "./meta-inscricao.server";

function adminFalso(error: unknown = null) {
  const gravado: { valores?: Record<string, unknown>; filtros: Array<[string, unknown]> } = { filtros: [] };
  const cadeia: Record<string, unknown> = {
    update: (v: Record<string, unknown>) => {
      gravado.valores = v;
      return cadeia;
    },
    eq: (c: string, v: unknown) => {
      gravado.filtros.push([c, v]);
      return cadeia;
    },
    then: (ok: (r: unknown) => unknown) => ok({ error }),
  };
  return { admin: { from: () => cadeia }, gravado };
}

const alvo = { companyId: "C1", pageId: "P1", pageAccessToken: "tok" };

// Com chaves: o vitest executa o que o beforeEach devolve como limpeza.
beforeEach(() => {
  listPageSubscribedApps.mockReset();
});

describe("marca de recebimento da página", () => {
  it("liga quando o nosso app está inscrito em leadgen", async () => {
    listPageSubscribedApps.mockResolvedValue([{ id: "APP", subscribed_fields: ["leadgen"] }]);
    const { admin, gravado } = adminFalso();
    expect(await conferirInscricao(admin, alvo, "APP")).toBe(true);
    expect(gravado.valores).toMatchObject({ subscribed: true });
    expect(gravado.valores?.subscribed_at).toEqual(expect.any(String));
    // Só a linha que estava diferente, e só a desta empresa.
    expect(gravado.filtros).toEqual([["company_id", "C1"], ["page_id", "P1"], ["subscribed", false]]);
  });
  it("desliga quando só outro app está inscrito, ou o nosso sem leadgen", async () => {
    for (const apps of [[{ id: "OUTRO", subscribed_fields: ["leadgen"] }], [{ id: "APP", subscribed_fields: ["feed"] }], []]) {
      listPageSubscribedApps.mockResolvedValue(apps);
      const { admin, gravado } = adminFalso();
      expect(await conferirInscricao(admin, alvo, "APP")).toBe(false);
      expect(gravado.valores).toEqual({ subscribed: false, subscribed_at: null });
      expect(gravado.filtros).toContainEqual(["subscribed", true]);
    }
  });
  it("sem resposta da Meta, ou sem o id do app, não grava nada", async () => {
    listPageSubscribedApps.mockRejectedValue(new Error("fora do ar"));
    const a = adminFalso();
    expect(await conferirInscricao(a.admin, alvo, "APP")).toBeNull();
    expect(await conferirInscricao(a.admin, alvo, "")).toBeNull();
    expect(a.gravado.valores).toBeUndefined();
  });
  it("é chamada ao salvar a escolha de páginas e ao buscar formulários, e a tela se atualiza", () => {
    expect(readFileSync("src/lib/meta-oauth.functions.ts", "utf8")).toContain("await conferirInscricao(admin,");
    expect(readFileSync("src/lib/meta-forms.functions.ts", "utf8")).toContain("await conferirInscricao(supabaseAdmin,");
    const tela = readFileSync("src/routes/_app.integrations.meta.tsx", "utf8");
    const i = tela.indexOf("const syncFormsMutation");
    expect(tela.slice(i, tela.indexOf("const importMutation", i))).toContain('queryKey: ["meta-connection"]');
  });
});
