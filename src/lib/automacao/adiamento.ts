/**
 * O que fazer com o job quando alguma ação ficou para depois (fora do horário).
 */
import type { ResultadoDeAcao } from "./executarAcoes";

export interface PlanoDoJob {
  status: "done" | "failed" | "pending";
  /** Não reservar antes disto; `null` = o quanto antes. */
  run_after: string | null;
  attempts: number;
}

export function planejarJob(
  resultados: ResultadoDeAcao[],
  tentativas: number,
  maximo: number,
): PlanoDoJob {
  const falhou = resultados.some((r) => r.status === "falhou");
  const esgotou = tentativas >= maximo;
  const adiadas = resultados.filter((r) => r.status === "adiada" && r.ate);

  // Falha com tentativa sobrando vem primeiro: a adiada se reavalia junto.
  if (adiadas.length && (!falhou || esgotou)) {
    const quando = adiadas.map((r) => r.ate as string).sort()[0];
    // Esperar o horário não é errar: a tentativa não conta.
    return { status: "pending", run_after: quando, attempts: Math.max(0, tentativas - 1) };
  }
  const status = !falhou ? "done" : esgotou ? "failed" : "pending";
  return { status, run_after: null, attempts: tentativas };
}

/** Regra desligada enquanto esperava: o que estava adiado não sai mais. */
export function cancelarAdiadas(resultados: ResultadoDeAcao[]): ResultadoDeAcao[] {
  return resultados.map((r) =>
    r.status === "adiada"
      ? { id: r.id, acao: r.acao, status: "pulada", detalhe: "Regra desligada antes do horário de envio" }
      : r,
  );
}
