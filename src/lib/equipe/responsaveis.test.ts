import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { montarResponsaveis } from "./responsaveis";

const vinculos = [{ user_id: "2", role: "member" }, { user_id: "1", role: "owner" }, { user_id: "3", role: "viewer" }];
const perfis = [
  { id: "1", full_name: "Dora", email: "dora@x.test" },
  { id: "2", full_name: "  ", email: "aline@x.test" },
];

describe("responsáveis", () => {
  it("usa o nome, depois o começo do e-mail, e ordena", () => {
    expect(montarResponsaveis(vinculos, perfis, false).map((r) => r.nome)).toEqual(["aline", "Dora", "Sem nome"]);
  });
  it("e-mail só para quem administra", () => {
    expect(montarResponsaveis(vinculos, perfis, false).every((r) => r.email === null)).toBe(true);
    expect(montarResponsaveis(vinculos, perfis, true).find((r) => r.userId === "1")?.email).toBe("dora@x.test");
  });
  it("a tela pede a lista ao servidor, que confere o vínculo de quem pede", () => {
    const servico = readFileSync("src/modules/crm/services/teamService.ts", "utf8");
    expect(servico).toContain("listarResponsaveis(");
    expect(servico).not.toContain(".from('memberships')");
    const servidor = readFileSync("src/lib/equipe.functions.ts", "utf8");
    const funcao = servidor.slice(servidor.indexOf("export const listarResponsaveis"), servidor.indexOf("export const criarConvite"));
    expect(funcao).toContain("requireSupabaseAuth");
    expect(funcao).toContain("papelNaEmpresa(admin, context.userId)");
    expect(funcao).toContain('.eq("company_id", companyId)');
  });
});
