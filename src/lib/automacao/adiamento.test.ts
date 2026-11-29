import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { proximaAbertura } from "../whatsapp/politica";
import { cancelarAdiadas, planejarJob } from "./adiamento";
import type { ResultadoDeAcao } from "./executarAcoes";

const ok: ResultadoDeAcao = { id: "a", acao: "etiquetar", status: "ok" };
const falhou: ResultadoDeAcao = { id: "f", acao: "webhook", status: "falhou" };
const adiada = (ate: string, id = "d"): ResultadoDeAcao => ({ id, acao: "enviar_template", status: "adiada", ate });

describe("plano do job", () => {
  it("só adiada: fica pendente até a abertura mais próxima, sem gastar tentativa", () => {
    expect(planejarJob([ok, adiada("2026-10-17T11:00:00.000Z", "x"), adiada("2026-10-16T11:00:00.000Z")], 1, 4)).toEqual({
      status: "pending",
      run_after: "2026-10-16T11:00:00.000Z",
      attempts: 0,
    });
  });
  it("falha com tentativa sobrando é retentada logo, mesmo havendo adiada", () => {
    expect(planejarJob([falhou, adiada("2026-10-16T11:00:00.000Z")], 2, 4)).toEqual({ status: "pending", run_after: null, attempts: 2 });
  });
  it("falha esgotada não mata a mensagem adiada", () => {
    expect(planejarJob([falhou, adiada("2026-10-16T11:00:00.000Z")], 4, 4)).toEqual({
      status: "pending",
      run_after: "2026-10-16T11:00:00.000Z",
      attempts: 3,
    });
  });
  it("sem adiamento, continua como antes", () => {
    expect(planejarJob([ok], 1, 4).status).toBe("done");
    expect(planejarJob([falhou], 1, 4).status).toBe("pending");
    expect(planejarJob([falhou], 4, 4).status).toBe("failed");
  });
  it("regra desligada cancela só o que estava adiado", () => {
    expect(cancelarAdiadas([ok, adiada("2026-10-16T11:00:00.000Z")]).map((r) => r.status)).toEqual(["ok", "pulada"]);
  });
});

describe("próxima abertura da janela (São Paulo)", () => {
  const abre = (agora: string, inicio = 8, fim = 21) => proximaAbertura({ inicio, fim }, new Date(agora)).toISOString();
  it("de madrugada abre no mesmo dia", () => expect(abre("2026-10-16T03:20:00Z")).toBe("2026-10-16T11:00:00.000Z"));
  it("à noite abre no dia seguinte", () => expect(abre("2026-10-17T00:30:00Z")).toBe("2026-10-17T11:00:00.000Z"));
  it("às 21h em ponto já está fechada", () => expect(abre("2026-10-17T00:00:00Z")).toBe("2026-10-17T11:00:00.000Z"));
  it("janela que cruza a meia-noite", () => expect(abre("2026-10-16T15:00:00Z", 18, 2)).toBe("2026-10-16T21:00:00.000Z"));
});

describe("fila no banco e no despachante", () => {
  const sql = readFileSync("supabase/migrations/20261129210000_adiar_envio_fora_do_horario.sql", "utf8");
  const rota = readFileSync("src/routes/api/public/cron/automation-dispatch.ts", "utf8");
  it("a reserva não pega job antes da hora", () => {
    expect(sql).toContain("add column if not exists run_after timestamptz");
    expect(sql).toContain("and (run_after is null or run_after <= now())");
  });
  it("o despachante grava o plano e confere a regra de quem esperou", () => {
    expect(rota).toContain("planejarJob(resultados, job.attempts, MAX_TENTATIVAS)");
    expect(rota).toContain("cancelarAdiadas(job.resultado ?? [])");
    expect(rota).toContain("recuperarEventosParados(admin)");
  });
});
