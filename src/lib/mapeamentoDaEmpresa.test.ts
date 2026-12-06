import { describe, expect, it } from "vitest";
import { conferirMapeamentoDaEmpresa, MAPEAMENTO_DE_OUTRA_EMPRESA } from "./mapeamentoDaEmpresa.server";

const EMPRESA = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ETAPA_DA_EMPRESA = "e1000000-0000-0000-0000-000000000001";
const ETAPA_ALHEIA = "e2000000-0000-0000-0000-000000000002";
const MEMBRO = "a1000000-0000-0000-0000-000000000001";
const ESTRANHO = "a2000000-0000-0000-0000-000000000002";
const MAPEAMENTO = "b1000000-0000-0000-0000-000000000001";

/** Banco de mentira que respeita os filtros `eq` e `in` que a conferência usa. */
function banco(linhas: Record<string, Array<Record<string, unknown>>>) {
  return {
    from: (tabela: string) => {
      const filtros: Array<[string, unknown]> = [];
      const consulta: any = {
        select: () => consulta,
        eq: (c: string, v: unknown) => (filtros.push([c, v]), consulta),
        in: (c: string, v: unknown[]) => (filtros.push([c, new Set(v)]), consulta),
        maybeSingle: async () => ({ data: achar()[0] ?? null, error: null }),
        then: (ok: (r: unknown) => unknown) => ok({ data: achar(), error: null }),
      };
      const achar = () =>
        (linhas[tabela] ?? []).filter((l) =>
          filtros.every(([c, v]) => (v instanceof Set ? v.has(l[c]) : l[c] === v)),
        );
      return consulta;
    },
  };
}

const admin = banco({
  stages: [{ id: ETAPA_DA_EMPRESA, company_id: EMPRESA }, { id: ETAPA_ALHEIA, company_id: "outra" }],
  memberships: [{ user_id: MEMBRO, company_id: EMPRESA }, { user_id: ESTRANHO, company_id: "outra" }],
  meta_form_mappings: [{ id: MAPEAMENTO, company_id: EMPRESA, form_id: "F1", pipeline_id: null }],
});

const base = { form_id: "F1" };

describe("mapeamento de formulário só aponta para o que é da empresa", () => {
  it("aceita etapa e responsável da própria empresa", async () => {
    await expect(
      conferirMapeamentoDaEmpresa(admin, EMPRESA, { ...base, stage_id: ETAPA_DA_EMPRESA, assigned_to: MEMBRO }),
    ).resolves.toBeUndefined();
  });

  it("recusa etapa de outra empresa", async () => {
    await expect(conferirMapeamentoDaEmpresa(admin, EMPRESA, { ...base, stage_id: ETAPA_ALHEIA })).rejects.toThrow(
      MAPEAMENTO_DE_OUTRA_EMPRESA,
    );
  });

  it("recusa responsável de outra empresa", async () => {
    await expect(conferirMapeamentoDaEmpresa(admin, EMPRESA, { ...base, assigned_to: ESTRANHO })).rejects.toThrow(
      MAPEAMENTO_DE_OUTRA_EMPRESA,
    );
  });

  it("confere também o que as regras de qualificação apontam", async () => {
    const regra = (action: string, param: unknown) => ({ ...base, qualification_rules: [{ action, param }] });
    await expect(conferirMapeamentoDaEmpresa(admin, EMPRESA, regra("set_stage", ETAPA_ALHEIA))).rejects.toThrow();
    await expect(conferirMapeamentoDaEmpresa(admin, EMPRESA, regra("set_assigned_to", ESTRANHO))).rejects.toThrow();
    await expect(conferirMapeamentoDaEmpresa(admin, EMPRESA, regra("set_stage", "não é uuid"))).rejects.toThrow();
    await expect(conferirMapeamentoDaEmpresa(admin, EMPRESA, regra("set_stage", ETAPA_DA_EMPRESA))).resolves.toBeUndefined();
    // Ações que não apontam para linhas não são conferidas.
    await expect(conferirMapeamentoDaEmpresa(admin, EMPRESA, regra("add_tag", "qualquer coisa"))).resolves.toBeUndefined();
  });

  it("o id do mapeamento tem de ser da empresa e do mesmo formulário", async () => {
    await expect(conferirMapeamentoDaEmpresa(admin, EMPRESA, { ...base, id: MAPEAMENTO })).resolves.toBeUndefined();
    await expect(
      conferirMapeamentoDaEmpresa(admin, EMPRESA, { ...base, id: "b2000000-0000-0000-0000-000000000009" }),
    ).rejects.toThrow(MAPEAMENTO_DE_OUTRA_EMPRESA);
    await expect(conferirMapeamentoDaEmpresa(admin, "outra", { ...base, id: MAPEAMENTO })).rejects.toThrow();
  });

  it("funil: só vale o que já está gravado neste formulário", async () => {
    await expect(
      conferirMapeamentoDaEmpresa(admin, EMPRESA, { ...base, pipeline_id: "c0000000-0000-0000-0000-000000000001" }),
    ).rejects.toThrow(MAPEAMENTO_DE_OUTRA_EMPRESA);
    await expect(conferirMapeamentoDaEmpresa(admin, EMPRESA, { ...base, pipeline_id: null })).resolves.toBeUndefined();
  });
});
