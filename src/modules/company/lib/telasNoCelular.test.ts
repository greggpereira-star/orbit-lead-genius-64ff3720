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
    expect(topo).toContain("min-w-0 max-w-md flex-1");
    for (const morto of ["Billing", "My Account", "Logout"]) expect(topo).not.toContain(morto);
  });
  it("configurações têm lista no celular e nomes em português", () => {
    const rota = ler("src/routes/_app.settings.tsx");
    // No celular a raiz é uma lista agrupada, com todas as seções.
    expect(rota).toContain('aria-label="Lista das configurações"');
    const grupos = rota.slice(rota.indexOf("const GRUPOS_DA_LISTA"), rota.indexOf("function ListaDeSecoes"));
    for (const [, to] of rota.matchAll(/\{ title: "[^"]+", icon: \w+, to: "([^"]+)" \}/g)) expect(grupos).toContain(`"${to}"`);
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

describe("casca de aplicativo no celular", () => {
  const ler = (a: string) => readFileSync(a, "utf8");
  it("barra de abas no rodapé, sem botão de menu lateral no topo", () => {
    const casca = ler("src/components/layout/AppLayout.tsx");
    expect(casca).toContain("<BarraDeAbas naoLidas={unreadCount} />");
    expect(casca.match(/useInboxNotifications\(/g)).toHaveLength(1);
    expect(ler("src/design-system/components/AppSidebar.tsx")).not.toContain("useInboxNotifications");
    expect(ler("src/design-system/components/Topbar.tsx")).not.toContain("Abrir menu");
  });
  it("o menu Mais respeita telas só de administrador e leva a Configurações", () => {
    const barra = ler("src/design-system/components/BarraDeAbas.tsx");
    expect(barra).toContain("!i.soAdmin || administra");
    expect(barra).toContain("to: '/settings'");
    expect(barra).toContain("env(safe-area-inset-bottom)");
  });
  it("diálogo próprio de rolagem mantém margem e rolagem no celular", () => {
    for (const a of ["src/components/ui/command.tsx", "src/modules/crm/components/LeadDetailDialog.tsx", "src/modules/crm/components/StageManagerDialog.tsx", "src/modules/atendimento/components/NovoTemplate.tsx"]) {
      expect(ler(a)).toContain("max-sm:overflow-hidden max-sm:p-0");
    }
  });
  it("as regras de toque e letra não alcançam o quiz público", () => {
    const css = ler("src/styles.css");
    const bloco = css.slice(css.indexOf("Celular com cara de aplicativo"));
    expect(bloco).toContain("html:has(.casca-do-app)");
    expect(bloco).not.toMatch(/^\s*(input|button|h1|main)\s*[,{]/m);
  });
});

describe("construtor de quiz no celular", () => {
  const ler = (a: string) => readFileSync(a, "utf8");
  const construtor = ler("src/routes/_app.quizzes_.$id.builder.tsx");
  it("tem barra de ações embaixo, com mover e excluir o bloco escolhido", () => {
    expect(construtor).toContain("<BarraDoEditor");
    expect(construtor).toContain("moverBloco(-1)");
    expect(construtor).toContain("moverBloco(1)");
  });
  it("o primeiro toque escolhe o bloco; só o segundo abre a edição", () => {
    expect(construtor).toContain("if (!isDesktop && blockId !== activeBlockId)");
  });
  it("as folhas sobem do rodapé e têm Concluído no lugar do X sobre as abas", () => {
    expect(construtor).toContain('side="bottom"');
    expect(construtor).toContain("[&>button]:hidden");
    expect(construtor).toContain("Concluído");
  });
  it("o menu do celular alcança o que saiu do topo", () => {
    const menu = construtor.slice(construtor.indexOf('aria-label="Menu do quiz"'), construtor.indexOf('<div className="contents max-lg:hidden">'));
    for (const destino of ["Configurações", "Regras de acesso", "Resultados", "Análise", "Respostas", "Leads", "Performance", "Salvamento automático"]) {
      expect(menu).toContain(destino);
    }
  });
  it("o fluxo no celular é uma lista que usa os mesmos diálogos de salto do diagrama", () => {
    const fluxo = ler("src/modules/quiz/components/QuizFlowView.tsx");
    const celular = fluxo.slice(fluxo.indexOf("function FluxoNoCelular"));
    for (const peca of ["<MapaDoQuiz", "<DialogoDeSalto", "<DialogoDeSaltoNovo", "onEditarSalto?.(", "onCriarSalto?.("]) {
      expect(celular).toContain(peca);
    }
  });
});
