import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { dataDoPreenchimento } from "./meta-data-do-preenchimento";

const RECEBIDO = "2026-10-08T07:57:02.586Z";

describe("data do preenchimento ao reprocessar", () => {
  it("evento do webhook: usa o created_time em segundos", () => {
    const s = Date.parse("2026-10-08T07:56:50.000Z") / 1000;
    expect(dataDoPreenchimento({ field: "leadgen", value: { created_time: s } }, RECEBIDO)).toBe("2026-10-08T07:56:50.000Z");
  });
  it("evento de importação: usa a data do lead", () => {
    expect(dataDoPreenchimento({ lead: { created_time: "2026-09-01T10:00:00+0000" } }, RECEBIDO)).toBe("2026-09-01T10:00:00.000Z");
  });
  it("sem data válida, fica a de quando o evento chegou", () => {
    for (const bruto of [null, {}, { value: {} }, { value: { created_time: "x" } }, { lead: { created_time: "x" } }]) {
      expect(dataDoPreenchimento(bruto, RECEBIDO)).toBe(RECEBIDO);
    }
  });
  it("o botão e o cron passam a data adiante", () => {
    for (const arquivo of ["src/lib/meta-forms.functions.ts", "src/routes/api/public/cron/meta-reprocess-failed.ts"]) {
      expect(readFileSync(arquivo, "utf8")).toContain("createdTime: dataDoPreenchimento(ev.raw_payload, ev.");
    }
  });
});
