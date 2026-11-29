import { describe, expect, it } from "vitest";
import type { LeadRow } from "../services/leadService";
import { getLeadCity } from "./leadFields";

const lead = (metadata: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  ({ phone: "+5527999990000", city: null, metadata, ...extra }) as unknown as LeadRow;

describe("cidade do lead", () => {
  it("a resposta do formulário vale mais que o DDD", () => {
    expect(getLeadCity(lead({ city: "PRADO" }))).toEqual({ label: "Prado", inferred: false });
    expect(getLeadCity(lead({ "Qual sua cidade?": "teixeira de freitas" }))).toEqual({ label: "Teixeira de Freitas", inferred: false });
  });
  it("a cidade cadastrada vale mais que a resposta", () => {
    expect(getLeadCity(lead({ city: "Prado" }, { city: "Serra" }))?.label).toBe("Serra");
  });
  it("sem resposta que preste, volta ao DDD e avisa que é palpite", () => {
    for (const m of [{}, { city: "  " }, { city: "-" }, { city: "29900" }, { city: ["Prado"] }]) {
      expect(getLeadCity(lead(m))?.inferred, JSON.stringify(m)).toBe(true);
    }
  });
  it("cidade de interesse não é onde a pessoa está", () => {
    expect(getLeadCity(lead({ cidade_de_interesse: "Guarapari" }))?.inferred).toBe(true);
  });
});
