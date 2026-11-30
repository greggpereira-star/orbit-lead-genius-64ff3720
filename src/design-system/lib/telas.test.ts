import { describe, expect, it } from "vitest";
import { telaAtual } from "./telas";

describe("título e voltar do topo no celular", () => {
  it("telas principais não têm voltar", () => {
    expect(telaAtual("/dashboard")).toEqual({ titulo: "Início" });
    expect(telaAtual("/leads/abc")).toEqual({ titulo: "Leads" });
    expect(telaAtual("/integrations/meta")).toEqual({ titulo: "Meta Lead Ads" });
  });
  it("configurações: a lista, o perfil, a seção e a página dentro da seção", () => {
    expect(telaAtual("/settings")).toEqual({ titulo: "Configurações" });
    expect(telaAtual("/settings/", "perfil")).toEqual({ titulo: "Seu perfil", voltar: { to: "/settings" } });
    expect(telaAtual("/settings/equipe")).toEqual({ titulo: "Equipe", voltar: { to: "/settings" } });
    expect(telaAtual("/settings/conexoes/123")).toEqual({ titulo: "Conexões", voltar: { to: "/settings/conexoes" } });
  });
  it("subtelas voltam para a tela de origem", () => {
    expect(telaAtual("/quizzes/1/performance")).toEqual({ titulo: "Desempenho", voltar: { to: "/quizzes" } });
    expect(telaAtual("/chat-reports").voltar).toEqual({ to: "/inbox" });
  });
  it("endereço desconhecido mostra o nome do sistema", () => {
    expect(telaAtual("/qualquer")).toEqual({ titulo: "ALT Leadflow" });
  });
});
