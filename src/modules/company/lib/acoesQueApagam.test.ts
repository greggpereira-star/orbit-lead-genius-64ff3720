import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (a: string) => readFileSync(a, "utf8");

describe("nada é apagado em um toque", () => {
  it.each([
    ["src/modules/capture/components/FormList.tsx", "deleteMutation.mutate(paraExcluir.id)", "setParaExcluir(form)"],
    ["src/modules/crm/components/LeadDetailDialog.tsx", "deleteMutation.mutate(notaParaExcluir)", "setNotaParaExcluir(n.id)"],
    ["src/modules/crm/components/LeadDetailDialog.tsx", "deleteMutation.mutate(anexoParaExcluir)", "setAnexoParaExcluir(a)"],
    ["src/routes/_app.integrations.meta.tsx", "aoConfirmar={() => disstartMutation.mutate()}", "onClick={() => setConfirmarDesconexao(true)}"],
    ["src/modules/automation/components/PainelDeAutomacao.tsx", "excluir.mutate(regraParaExcluir.id)", "setRegraParaExcluir({ id: r.id, name: r.name })"],
  ])("%s: o botão abre a pergunta e só a confirmação apaga", (arquivo, confirma, abre) => {
    const s = ler(arquivo);
    expect(s).toContain(abre);
    expect(s).toContain(confirma);
    expect(s).toContain("<ConfirmarAcao");
  });
  it("excluir no cartão do formulário não abre o editor junto, e os itens sem função saíram", () => {
    const s = ler("src/modules/capture/components/FormList.tsx");
    expect(s).toContain("e.stopPropagation(); setParaExcluir(form);");
    expect(s).not.toMatch(/>Duplicar<|>Relatórios</);
    expect(s).not.toContain("toast.error('Failed to delete form')");
  });
  it("no toque as ações da anotação e do anexo ficam visíveis", () => {
    const s = ler("src/modules/crm/components/LeadDetailDialog.tsx");
    expect(s).not.toMatch(/(^|[" ])opacity-0 [^"]*group-hover:opacity-100/);
  });
});

describe("menus sem item morto e em português", () => {
  it("busca rápida sai da conta de verdade e não promete o que não faz", () => {
    const s = ler("src/design-system/components/CommandPalette.tsx");
    expect(s).toContain("void logout()");
    expect(s).not.toMatch(/Run Automation Audit|Type a command|CommandShortcut/);
  });
  it("menu lateral: sem TV Mode, e a tela técnica só para quem administra", () => {
    const s = ler("src/design-system/components/AppSidebar.tsx");
    expect(s).not.toContain("TV Mode");
    expect(s).toContain("soAdmin: true");
    expect(s).toContain("!i.soAdmin || administra");
  });
  it("as telas de espera e erro não falam inglês nem jargão", () => {
    const app = ler("src/components/layout/AppLayout.tsx");
    const rota = ler("src/router.tsx") + ler("src/routes/__root.tsx");
    expect(app).not.toMatch(/Enterprise Integrity|System Fault|Abandon Session|tenant\./);
    expect(rota).not.toMatch(/Something went wrong|Page not found|Try again|Go home/);
    expect(ler("src/router.tsx")).not.toContain("{error?.message");
  });
});
