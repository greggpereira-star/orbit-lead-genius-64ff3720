import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { empresaQueAdministra, exigirPapel, SEM_PERMISSAO, SO_ADMINISTRADOR } from "../acessoPorEmpresa";
import { dispatchExternalCrm } from "../meta-lead-processor.server";

/** Vínculos de mentira: responde conforme os filtros de usuário e empresa. */
function adminCom(vinculos: Array<{ user_id: string; company_id: string; role: string }>) {
  return {
    from: () => {
      const filtros: Record<string, string> = {};
      const b: any = {
        select: () => b,
        limit: () => b,
        eq: (c: string, v: string) => ((filtros[c] = v), b),
        maybeSingle: async () => ({
          data: vinculos.find((x) => Object.entries(filtros).every(([c, v]) => (x as any)[c] === v)) ?? null,
        }),
      };
      return b;
    },
  };
}
const admin = adminCom([
  { user_id: "dono", company_id: "A", role: "owner" },
  { user_id: "atende", company_id: "A", role: "member" },
  { user_id: "le", company_id: "A", role: "viewer" },
  { user_id: "dono-b", company_id: "B", role: "owner" },
]);

describe("conferência por empresa", () => {
  it("quem é de outra empresa não vê, não atende e não administra", async () => {
    for (const quem of ["ver", "atender", "administrar"] as const) {
      await expect(exigirPapel(admin, "dono-b", "A", quem)).rejects.toThrow(SEM_PERMISSAO);
    }
  });
  it("cada papel faz só o que pode", async () => {
    await expect(exigirPapel(admin, "le", "A", "ver")).resolves.toBeUndefined();
    await expect(exigirPapel(admin, "le", "A", "atender")).rejects.toThrow();
    await expect(exigirPapel(admin, "atende", "A", "atender")).resolves.toBeUndefined();
    await expect(exigirPapel(admin, "atende", "A", "administrar")).rejects.toThrow();
    await expect(exigirPapel(admin, "dono", "A", "administrar")).resolves.toBeUndefined();
  });
  it("mudar a captação é só de dono ou administrador", async () => {
    await expect(empresaQueAdministra(admin, "dono")).resolves.toBe("A");
    await expect(empresaQueAdministra(admin, "atende")).rejects.toThrow(SO_ADMINISTRADOR);
    await expect(empresaQueAdministra(admin, "le")).rejects.toThrow(SO_ADMINISTRADOR);
  });
});

const trecho = (arquivo: string, nome: string) => {
  const s = readFileSync(arquivo, "utf8");
  const i = s.indexOf(`export const ${nome} = `);
  expect(i, nome).toBeGreaterThan(-1);
  const f = s.indexOf("\nexport const ", i + 10);
  return s.slice(i, f === -1 ? undefined : f);
};

describe("funções do Google Ads", () => {
  it.each([
    ["getGoogleAdsAuthUrl", "data.companyId, 'administrar'", "signState("],
    ["exchangeGoogleAdsCode", "companyId, 'administrar'", "fetch(GOOGLE_TOKEN_URL"],
    ["getGoogleAdsStatus", "data.companyId, 'ver'", ".from('integrations')"],
    ["listGoogleAdsAccounts", "data.companyId, 'administrar'", "getAccessToken("],
    ["listGoogleAdsConversionActions", "data.companyId, 'administrar'", "getAccessToken("],
  ])("%s confere o acesso antes de agir", (nome, conferencia, acao) => {
    const c = trecho("src/lib/google-oauth.functions.ts", nome);
    expect(c).toContain(`conferirAcesso(context.userId, ${conferencia})`);
    expect(c.indexOf("conferirAcesso(")).toBeLessThan(c.indexOf(acao));
  });
});

describe("funções da Meta", () => {
  it.each([
    "syncMetaLeadForms", "saveMetaFormMapping", "bulkSetMetaFormStage", "deleteMetaFormMapping",
    "deactivateMetaForm", "bulkDeactivateMetaForms", "reactivateMetaForm", "bulkReactivateMetaForms",
    "importMetaFormLeads", "retryMetaImportJob", "reprocessarLeadsFalhados",
  ])("%s exige dono ou administrador", (nome) => {
    const c = trecho("src/lib/meta-forms.functions.ts", nome);
    expect(c).toContain("empresaQueAdministra(supabaseAdmin, context.userId)");
    expect(c).not.toContain("resolveCompanyId(");
  });
  it.each(["startMetaOAuth", "setPageSubscription", "disconnectMeta"])("%s exige dono ou administrador", (nome) => {
    expect(trecho("src/lib/meta-oauth.functions.ts", nome)).toContain("empresaQueAdministra(");
  });
  it.each(["completeMetaOAuth", "listMetaPageCandidates", "saveMetaPages"])("%s confere o papel", (nome) => {
    expect(trecho("src/lib/meta-oauth.functions.ts", nome)).toContain("podeAdministrar(");
  });
  /* Função nova que escreva e esqueça a conferência derruba este teste. */
  it("nenhuma função de POST nos dois arquivos fica sem conferência", () => {
    for (const arquivo of ["src/lib/meta-forms.functions.ts", "src/lib/meta-oauth.functions.ts"]) {
      const s = readFileSync(arquivo, "utf8");
      for (const [, nome] of s.matchAll(/export const (\w+) = createServerFn\(\{ method: "POST" \}\)/g)) {
        expect(trecho(arquivo, nome), nome).toMatch(/empresaQueAdministra\(|podeAdministrar\(/);
      }
    }
  });
});

describe("webhook externo do CRM", () => {
  afterEach(() => vi.unstubAllGlobals());
  const enviar = async (config: Record<string, unknown>) => {
    const chamada = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", chamada);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await dispatchExternalCrm({} as never, { provider: "generic", config, leadId: "L", companyId: "A", payload: {} });
    return chamada;
  };
  it.each(["http://exemplo.com/x", "https://127.0.0.1/x", "https://169.254.169.254/", "https://kong:8000/x", "nada"])(
    "não chama destino inseguro: %s",
    async (url) => expect(await enviar({ webhook_url: url })).not.toHaveBeenCalled(),
  );
  it("destino público: sem seguir redirecionamento, com prazo e sem cabeçalho proibido", async () => {
    const chamada = await enviar({ webhook_url: "https://93.184.216.34/x", auth_header: "Host", auth_value: "kong" });
    const [, init] = chamada.mock.calls[0] as unknown as [URL, RequestInit];
    expect(init.redirect).toBe("manual");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.headers).toEqual({ "content-type": "application/json" });
  });
});

describe("banco", () => {
  it("o navegador não grava a configuração da captação", () => {
    const sql = readFileSync("supabase/migrations/20261129230000_escrita_da_meta_so_pelo_servidor.sql", "utf8");
    for (const t of ["meta_form_mappings", "meta_lead_import_jobs", "meta_lead_forms"]) {
      expect(sql).toContain(`revoke insert, update, delete on public.${t} from authenticated, anon;`);
    }
  });
});
