import { describe, expect, it } from "vitest";
import type { QuizSchema } from "../types";
import { montarMapaDoQuiz } from "./mapaDoQuiz";

const schema = {
  blocks: [
    { id: "a", type: "single-choice", title: "Qual?", options: [
      { id: "o1", label: "Sim", jumpToBlockId: "c" },
      { id: "o2", label: "Não" },
      { id: "o3", label: "Sumiu", jumpToBlockId: "zzz" },
      { id: "o4", label: "Eu mesma", jumpToBlockId: "a" },
    ] },
    { id: "b", type: "number", title: "Idade", logicRules: [{ op: "gte", value: 18, jumpToBlockId: "c" }] },
    { id: "c", type: "text", title: "Fim" },
  ],
  steps: [
    { id: "s1", name: "Entrada", blockIds: ["a"] },
    { id: "s2", blockIds: ["b"] },
    { id: "vazia", blockIds: [] },
    { id: "s3", name: "Final", blockIds: ["c"] },
  ],
  design: {},
  results: [],
} as unknown as QuizSchema;

describe("mapa do quiz em lista", () => {
  const mapa = montarMapaDoQuiz(schema, () => "conteudo");

  it("mantém a ordem e mostra etapa vazia", () => {
    expect(mapa.map((e) => e.resumo.nome)).toEqual(["Entrada", "Etapa 2", "Etapa 3", "Final"]);
    expect(mapa[2].resumo.natureza).toBe("vazia");
  });
  it("lista cada salto com a condição escrita e o destino", () => {
    expect(mapa[0].saltos[0]).toMatchObject({
      condicao: "Se escolher “Sim”",
      destino: { numero: 4, nome: "Final" },
      origem: { tipo: "opcao", blockId: "a", optionId: "o1" },
    });
    expect(mapa[1].saltos[0]).toMatchObject({ condicao: "Se ≥ 18", origem: { tipo: "regra", blockId: "b", indice: 0 } });
  });
  it("denuncia destino que não existe e ignora salto para a própria etapa", () => {
    expect(mapa[0].saltos.map((s) => s.destino === null)).toEqual([false, true]);
    expect(mapa[0].saltos).toHaveLength(2);
  });
});
