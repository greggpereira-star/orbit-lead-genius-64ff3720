import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { secaoDoEndereco } from "./secaoDeConfiguracoes";

const secoes = ["/settings/", "/settings/company", "/settings/conexoes", "/settings/horarios"];

describe("seção atual das configurações", () => {
  it("a raiz só vale para ela mesma", () => {
    expect(secaoDoEndereco(secoes, "/settings")).toBe("/settings/");
    expect(secaoDoEndereco(secoes, "/settings/horarios")).toBe("/settings/horarios");
  });
  it("subpágina pertence à seção; endereço desconhecido não marca nenhuma", () => {
    expect(secaoDoEndereco(secoes, "/settings/conexoes/123")).toBe("/settings/conexoes");
    expect(secaoDoEndereco(secoes, "/settings/outra")).toBe("");
  });
});

/* Medidas feitas a 375 px em 29/11/2026; estas linhas guardam o que as consertou. */
describe("telas no celular", () => {
  const ler = (a: string) => readFileSync(a, "utf8");
  it("a busca do topo encolhe, para o menu da conta não sair da tela", () => {
    const topo = ler("src/design-system/components/Topbar.tsx");
    expect(topo).toContain("flex-1 min-w-0 max-w-md");
    for (const morto of ["Billing", "My Account", "Logout"]) expect(topo).not.toContain(morto);
  });
  it("configurações têm lista no celular e nomes em português", () => {
    const rota = ler("src/routes/_app.settings.tsx");
    expect(rota).toContain('aria-label="Seção das configurações"');
    expect(rota).not.toMatch(/title: "(Profile|Company|Integrations|Security|Notifications)"/);
  });
  it("os formulários da Meta deixam de ser tabela abaixo de md", () => {
    const rota = ler("src/routes/_app.integrations.meta.tsx");
    expect(rota).toContain("block w-full text-sm border-collapse md:table");
    expect(rota).toContain("hidden md:table-header-group");
  });
  it("a ficha do lead cabe na tela e nome comprido não a alarga", () => {
    const ficha = ler("src/modules/crm/components/LeadDetailDialog.tsx");
    expect(ficha).toContain("flex max-h-[96dvh] max-w-[64rem] flex-col");
    expect(ficha).toContain("flex h-[82vh] min-h-0 flex-col");
    expect(ficha).toContain("line-clamp-2 max-w-[calc(100%+0.5rem)] break-words");
    // Grade sem coluna declarada cresce até o conteúdo e corta o texto.
    expect(ficha).not.toMatch(/className="grid (?!grid-cols-)/);
  });
  it("o chat mostra lista OU conversa, não abre conversa sozinho no celular e não esconde falha", () => {
    const rota = ler("src/routes/_app.inbox.tsx");
    expect(rota).toContain("lg:grid-cols-[320px_minmax(0,1fr)]");
    expect(rota).toContain("window.matchMedia('(min-width: 1024px)').matches");
    expect(rota).toContain("Não foi possível carregar as conversas");
    expect(rota).toContain('aria-label="Voltar para a lista de conversas"');
  });
});
