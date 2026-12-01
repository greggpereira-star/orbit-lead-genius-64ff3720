import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/20261201100000_perdido_nao_qualifica_no_analytics.sql", "utf8");

describe("lead perdido não é qualificado no Analytics", () => {
  it("corrige o resumo e o comparativo, excluindo a etapa de perda", () => {
    expect(sql).toContain("public.resumo_analytics(uuid,timestamptz)");
    expect(sql).toContain("public.comparativo_do_periodo(uuid,timestamptz,integer)");
    expect(sql).toContain("tipo_da_etapa <> ''lost''");
    expect(sql).toContain("j.kind <> ''lost''");
  });
  it("aborta se a função não for a esperada e pode rodar de novo", () => {
    expect(sql.match(/RAISE EXCEPTION/g)).toHaveLength(2);
    expect(sql.match(/RETURN; -- já aplicada/g)).toHaveLength(2);
  });
});
