import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { buscaDoQuiz } from "@/modules/quiz/lib/buscaDoQuiz";
import { escreverParametros, lerParametros } from "./parametrosDaUrl";

const idaEVolta = (busca: string) => escreverParametros(lerParametros(busca));

describe("parâmetros de anúncio no endereço", () => {
  it("ID de campanha de 18 dígitos chega inteiro, como texto", () => {
    const lido = lerParametros("?utm_campaign=120215678901234567&ad_id=120215678901234999");
    expect(lido.utm_campaign).toBe("120215678901234567");
    expect(lido.ad_id).toBe("120215678901234999");
  });
  it("o quiz aceita valores só com números, 'true' e parâmetro repetido", () => {
    const r = buscaDoQuiz.parse(
      lerParametros("?utm_content=12345&utm_source=true&utm_term=a&utm_term=b&fbclid=007&utm_medium=%7B%22a%22%3A1%7D"),
    );
    expect(r).toMatchObject({
      utm_content: "12345",
      utm_source: "true",
      utm_term: "a",
      fbclid: "007",
      utm_medium: '{"a":1}',
    });
  });
  it("o endereço reescrito é igual ao recebido: sem aspas, sem arredondar", () => {
    for (const busca of [
      "?utm_source=facebook&utm_campaign=120215678901234567&utm_content=12345",
      "?utm_campaign=%5BSOL+E+MAR%5D+-+29-06&gclid=Cj0KCQ",
      "?h_ad_id=120215678901234567&preview=1",
    ]) {
      expect(idaEVolta(busca)).toBe(busca);
    }
  });
  it("o que não é rastreio continua como antes", () => {
    expect(lerParametros("?dias=30&preview=1&aberto=true")).toEqual({ dias: 30, preview: 1, aberto: true });
    expect(escreverParametros({ dias: 30, conversa: "abc", vazio: undefined })).toBe("?dias=30&conversa=abc");
    expect(lerParametros(escreverParametros({ codigo: "42" })).codigo).toBe("42");
    expect(escreverParametros({})).toBe("");
  });
  it("valor inesperado nunca derruba o quiz", () => {
    const r = buscaDoQuiz.parse({ preview: "abc", utm_source: 12, utm_campaign: ["a"], gclid: null });
    expect(r).toEqual({});
  });
  it("o roteador e a rota do quiz usam estas regras", () => {
    const roteador = readFileSync("src/router.tsx", "utf8");
    expect(roteador).toContain("parseSearch: lerParametros");
    expect(roteador).toContain("stringifySearch: escreverParametros");
    expect(readFileSync("src/routes/q.$slug.tsx", "utf8")).toContain("buscaDoQuiz.parse(s)");
  });
});
