import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ResumoDeLeads } from "./ResumoDeLeads";

const props = { focos: [], origens: [], totalComOrigem: 0, origemAtiva: "all", aoEscolherOrigem: () => {} };

describe("tela de leads enquanto os dados não chegam", () => {
  it("o resumo mostra espera, sem número nem 'nenhum'", () => {
    const html = renderToStaticMarkup(<ResumoDeLeads carregando {...props} />);
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toMatch(/>0</);
    expect(html).not.toContain("Nenhum formulário");
  });
  it("a página considera espera tudo o que ainda não tem dado, e não troca lista por erro", () => {
    const rota = readFileSync("src/routes/_app.leads.tsx", "utf8");
    expect(rota).toContain("const carregando = leadsQuery.isPending || stagesQuery.isPending;");
    expect(rota).toContain("leadsQuery.isError && !leadsQuery.data");
    expect(rota.match(/carregando=\{carregando\}/g)).toHaveLength(2);
  });
});
