import { describe, expect, it } from "vitest";
import { textoSeguroParaMensagem, variaveisDoLead } from "./entradaPublica";
import type { QuizBlock } from "../types";

describe("textoSeguroParaMensagem", () => {
  it.each([
    ["Veja https://golpe.exemplo/pague agora", "Veja agora"],
    ["acesse www.golpe.com.br/x", "acesse"],
    ["fale em golpe.com/oferta", "fale em"],
    ["linha 1\nlinha 2\r\nlinha 3", "linha 1 linha 2 linha 3"],
    ["  Ana   Souza  ", "Ana Souza"],
  ])("%j vira %j", (entrada, saida) => expect(textoSeguroParaMensagem(entrada)).toBe(saida));

  it("preserva o que é nome comum, inclusive com ponto de abreviação", () => {
    expect(textoSeguroParaMensagem("Dr. João da Silva")).toBe("Dr. João da Silva");
    expect(textoSeguroParaMensagem("Maria D'Ávila")).toBe("Maria D'Ávila");
  });

  it("limita o tamanho e aceita o que não é texto", () => {
    expect(textoSeguroParaMensagem("x".repeat(500))).toHaveLength(200);
    expect(textoSeguroParaMensagem(null)).toBe("");
    expect(textoSeguroParaMensagem(42)).toBe("42");
  });
});

describe("variaveisDoLead", () => {
  const blocos = [
    { id: "b1", type: "short-text", outputVariable: "dor" },
    { id: "b2", type: "single-choice", outputVariable: "desejo", options: [{ id: "o1", label: "Emagrecer", value: "emagrecer" }] },
    { id: "b3", type: "heading" },
  ] as unknown as QuizBlock[];

  it("monta as variáveis a partir das respostas gravadas, sem links", () => {
    expect(variaveisDoLead(blocos, { b1: "ver https://golpe.exemplo agora", b2: "o1" })).toEqual({
      dor: "ver agora",
      desejo: "emagrecer",
    });
  });

  it("sem respostas gravadas não há variável", () => {
    expect(variaveisDoLead(blocos, null)).toEqual({});
    expect(variaveisDoLead(blocos, {})).toEqual({});
  });
});
