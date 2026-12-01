/**
 * Dias de calendário no horário de São Paulo, e a janela "últimos N dias".
 * Início e quiz usam as mesmas funções para os números baterem entre si.
 */
export const FUSO_PADRAO_DOS_NUMEROS = "America/Sao_Paulo";
const DIA = 86_400_000;

export function diaNoFuso(quando: string | number | Date, fuso = FUSO_PADRAO_DOS_NUMEROS): string {
  // "en-CA" escreve a data como AAAA-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(quando),
  );
}

export function somarDias(dia: string, n: number): string {
  return new Date(Date.parse(`${dia}T12:00:00Z`) + n * DIA).toISOString().slice(0, 10);
}

/** O instante (UTC) em que o dia começa naquele fuso. */
export function inicioDoDia(dia: string, fuso = FUSO_PADRAO_DOS_NUMEROS): Date {
  const palpite = Date.parse(`${dia}T00:00:00Z`);
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: fuso, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(palpite)).map((p) => [p.type, p.value]),
  );
  const naParede = Date.UTC(+partes.year, +partes.month - 1, +partes.day, +partes.hour, +partes.minute, +partes.second);
  return new Date(palpite - (naParede - palpite));
}

export interface Janela {
  /** Os dias do período, do mais antigo a hoje. */
  dias: string[];
  desde: string;
  anteriorDesde: string;
  /** Mesmo ponto do dia que "agora", um período atrás. */
  anteriorAte: string;
}

export function janelaDoPeriodo(agora: number, quantos: number, fuso = FUSO_PADRAO_DOS_NUMEROS): Janela {
  const hoje = diaNoFuso(agora, fuso);
  const primeiro = somarDias(hoje, -(quantos - 1));
  const desde = inicioDoDia(primeiro, fuso);
  const anteriorDesde = inicioDoDia(somarDias(primeiro, -quantos), fuso);
  return {
    dias: Array.from({ length: quantos }, (_, i) => somarDias(primeiro, i)),
    desde: desde.toISOString(),
    anteriorDesde: anteriorDesde.toISOString(),
    anteriorAte: new Date(anteriorDesde.getTime() + (agora - desde.getTime())).toISOString(),
  };
}

