/**
 * Regras puras da tela de Leads: filtrar, contar e agrupar.
 *
 * Todo número clicável da tela sai de `contarCom`, que aplica o MESMO filtro
 * que o clique vai aplicar. Assim o contador nunca promete uma lista diferente
 * da que abre.
 */
import { channelLabel, getLeadOrigin } from "./leadFields";
import type { LeadRow } from "../services/leadService";

export type Periodo = "all" | "24h" | "7d";

export interface FiltrosDaLista {
  /** `stages.id` ou "all". */
  etapa: string;
  periodo: Periodo;
  /** "all", "mine", "unassigned" ou o id de quem atende. */
  responsavel: string;
  /** Chave de `chaveDoCanal` ou "all". */
  canal: string;
  /** Nome do formulário ou quiz, ou "all". */
  origem: string;
  temperatura: "all" | "hot" | "warm" | "cold";
}

export const SEM_FILTRO: FiltrosDaLista = {
  etapa: "all", periodo: "all", responsavel: "all", canal: "all", origem: "all", temperatura: "all",
};

const DIA = 86_400_000;

const etapaDe = (l: LeadRow) => (l as { stage_id?: string | null }).stage_id ?? null;

/** "facebook" e "Facebook" são o mesmo canal escrito de dois jeitos. */
export function chaveDoCanal(l: LeadRow): string {
  return (l.source || l.utm_source || "direct").trim().toLowerCase();
}

export function rotuloDoCanalDeOrigem(chave: string): string {
  if (chave === "meta_leadads") return "Meta Lead Ads";
  if (chave === "direct") return "Direto";
  return channelLabel(chave);
}

/** Só temperatura gravada de verdade: a derivada do score zerado diria "frio" para quase todos. */
export const temperaturaGravada = (l: LeadRow) => l.temperature ?? l.lead_temperature ?? null;

export function filtrarLeads(
  leads: LeadRow[],
  f: FiltrosDaLista,
  ctx: { agora: number; usuarioId: string | null },
): LeadRow[] {
  const desde = f.periodo === "24h" ? ctx.agora - DIA : f.periodo === "7d" ? ctx.agora - 7 * DIA : null;
  return leads.filter((l) => {
    if (f.etapa !== "all" && etapaDe(l) !== f.etapa) return false;
    if (desde !== null && new Date(l.created_at).getTime() < desde) return false;
    if (f.responsavel === "unassigned" && l.assigned_to) return false;
    if (f.responsavel === "mine" && (!ctx.usuarioId || l.assigned_to !== ctx.usuarioId)) return false;
    if (!["all", "mine", "unassigned"].includes(f.responsavel) && l.assigned_to !== f.responsavel) return false;
    if (f.canal !== "all" && chaveDoCanal(l) !== f.canal) return false;
    if (f.origem !== "all" && getLeadOrigin(l) !== f.origem) return false;
    if (f.temperatura !== "all" && l.temperature !== f.temperatura && l.lead_temperature !== f.temperatura) return false;
    return true;
  });
}

/** Quantos a lista mostraria se este pedaço do filtro mudasse, mantendo o resto. */
export function contarCom(
  leads: LeadRow[],
  filtros: FiltrosDaLista,
  mudanca: Partial<FiltrosDaLista>,
  ctx: { agora: number; usuarioId: string | null },
): number {
  return filtrarLeads(leads, { ...filtros, ...mudanca }, ctx).length;
}

/** Valores distintos com contagem, do mais frequente ao menos. */
export function distribuir(leads: LeadRow[], chave: (l: LeadRow) => string | null): { valor: string; n: number }[] {
  const mapa = new Map<string, number>();
  for (const l of leads) {
    const v = chave(l);
    if (v) mapa.set(v, (mapa.get(v) ?? 0) + 1);
  }
  return [...mapa].map(([valor, n]) => ({ valor, n })).sort((a, b) => b.n - a.n || a.valor.localeCompare(b.valor, "pt-BR"));
}

export type GrupoDeChegada = "Hoje" | "Ontem" | "Nos 7 dias anteriores" | "Nos 30 dias anteriores" | "Há mais de 30 dias";

/** Dia do calendário local, não janela de 24 h: "ontem à noite" é ontem. */
export function grupoDeChegada(criadoEm: string, agora: number): GrupoDeChegada {
  const meiaNoite = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const dias = Math.round((meiaNoite(agora) - meiaNoite(new Date(criadoEm).getTime())) / DIA);
  if (dias <= 0) return "Hoje";
  if (dias === 1) return "Ontem";
  if (dias <= 8) return "Nos 7 dias anteriores";
  if (dias <= 31) return "Nos 30 dias anteriores";
  return "Há mais de 30 dias";
}

/** Agrupa mantendo a ordem de chegada da lista (que já vem do mais novo ao mais antigo). */
export function agruparPorChegada<T extends { created_at: string }>(leads: T[], agora: number) {
  const grupos: { titulo: GrupoDeChegada; leads: T[] }[] = [];
  for (const l of leads) {
    const titulo = grupoDeChegada(l.created_at, agora);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo?.titulo === titulo) ultimo.leads.push(l);
    else grupos.push({ titulo, leads: [l] });
  }
  return grupos;
}

/** Dias inteiros parado na etapa atual; usa a chegada quando a entrada na etapa não foi gravada. */
export function diasNaEtapa(l: LeadRow, agora: number): number {
  const desde = (l as { stage_entered_at?: string | null }).stage_entered_at ?? l.created_at;
  return Math.max(0, Math.floor((agora - new Date(desde).getTime()) / DIA));
}
