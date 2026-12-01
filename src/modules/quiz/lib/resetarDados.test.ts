import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc, from } }));

import { quizService } from "../services/quizService";
import { avisoDeFalhaAoResetar } from "./falhaAoResetar";

const sql = readFileSync("supabase/migrations/20261201150000_resetar_dados_do_quiz.sql", "utf8");

describe("resetar os dados do quiz", () => {
  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
  });

  it("apaga por uma função só e devolve o que o banco contou", async () => {
    rpc.mockResolvedValue({ data: { eventos: 7, submissoes: 3, leads: 2 }, error: null });
    await expect(quizService.resetarDados("q1")).resolves.toEqual({ eventos: 7, submissoes: 3, leads: 2 });
    expect(rpc).toHaveBeenCalledWith("resetar_dados_do_quiz", { p_quiz_id: "q1" });
    expect(from).not.toHaveBeenCalled(); // nenhuma exclusão solta pelo navegador
  });

  it("não informa sucesso quando o banco recusa", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "sem permissão" } });
    await expect(quizService.resetarDados("q1")).rejects.toMatchObject({ code: "42501" });
  });

  it("só afirma que nada foi apagado quando o banco respondeu", () => {
    expect(avisoDeFalhaAoResetar({ code: "42501" })).toContain("não tem permissão");
    expect(avisoDeFalhaAoResetar({ code: "57014" })).toContain("Nada foi apagado");
    for (const semResposta of [{ code: "", message: "TypeError: Failed to fetch" }, new Error("rede"), null]) {
      expect(avisoDeFalhaAoResetar(semResposta)).toContain("não confirmou");
    }
  });

  it("a função confere a permissão antes de apagar e não é aberta ao público", () => {
    expect(sql.indexOf("pode_excluir_lead(v_company_id)")).toBeLessThan(sql.indexOf("DELETE FROM"));
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.resetar_dados_do_quiz(uuid) FROM PUBLIC, anon");
  });
});
