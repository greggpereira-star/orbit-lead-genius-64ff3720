/**
 * Os números do Início, calculados sem tocar no banco.
 *
 * Regras que estes números seguem:
 * - o dia é o de São Paulo (em UTC ele virava às 21h);
 * - "últimos N dias" são N dias de calendário, contando hoje, e o gráfico soma o mesmo que o cartão;
 * - o período anterior é comparado até a mesma hora, e só quando já havia dados nele inteiro;
 * - sem base para uma taxa, o valor é `null` e a tela mostra "—", nunca 0%.
 */
import { chaveDoCanal, rotuloDoCanalDeOrigem } from "@/modules/crm/lib/listaDeLeads";
import type { LeadRow } from "@/modules/crm/services/leadService";
import { contarVisitantes, taxaDeConclusao } from "@/modules/quiz/lib/contagemDeVisitantes";

export const FUSO_DO_INICIO = "America/Sao_Paulo";
const DIA = 86_400_000;
const MAIORES_ORIGENS = 5;

export function diaNoFuso(quando: string | number | Date, fuso = FUSO_DO_INICIO): string {
  // "en-CA" escreve a data como AAAA-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(quando),
  );
}

export function somarDias(dia: string, n: number): string {
  return new Date(Date.parse(`${dia}T12:00:00Z`) + n * DIA).toISOString().slice(0, 10);
}

/** O instante (UTC) em que o dia começa naquele fuso. */
export function inicioDoDia(dia: string, fuso = FUSO_DO_INICIO): Date {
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

export function janelaDoPeriodo(agora: number, quantos: number, fuso = FUSO_DO_INICIO): Janela {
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

export interface LeadDoInicio {
  id: string;
  name: string | null;
  source: string | null;
  utm_source?: string | null;
  temperature: string | null;
  score: number | null;
  created_at: string;
  metadata: Record<string, unknown> | null;
}

export interface EntradaDoInicio {
  janela: Janela;
  fuso?: string;
  leads: LeadDoInicio[];
  anterior: number;
  totalGeral: number;
  primeiroLeadEm: string | null;
  eventosDoQuiz: { event_type: string; session_id: string | null; created_at: string }[];
  metaProcessados: number;
  metaComFalha: number;
  enviosAoCrm: { status: string | null }[];
  cliques: { lead_id: string | null; tracking: Record<string, string | null> | null; capi_status: string | null }[];
}

export interface Contagem { name: string; value: number }

const maiores = (m: Map<string, number>, n = 5): Contagem[] =>
  [...m].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, n);
const somar = (m: Map<string, number>, chave: string) => m.set(chave, (m.get(chave) ?? 0) + 1);
const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export const nomeDaOrigem = (l: Pick<LeadDoInicio, "source" | "utm_source">) =>
  rotuloDoCanalDeOrigem(chaveDoCanal(l as unknown as LeadRow));

export function calcularInicio(e: EntradaDoInicio) {
  const fuso = e.fuso ?? FUSO_DO_INICIO;
  const temperatura = { hot: 0, warm: 0, cold: 0, semClassificacao: 0 };
  const origens = new Map<string, number>();
  const formularios = new Map<string, number>();
  const campanhas = new Map<string, number>();
  const porDia = new Map(e.janela.dias.map((d) => [d, { leads: 0, quiz: [] as EntradaDoInicio["eventosDoQuiz"] }]));

  for (const l of e.leads) {
    if (l.temperature === "hot" || l.temperature === "warm" || l.temperature === "cold") temperatura[l.temperature]++;
    else temperatura.semClassificacao++;
    somar(origens, nomeDaOrigem(l));
    const md = l.metadata ?? {};
    // Quem veio de formulário da Meta carrega o formulário nos dados, seja qual for a origem escrita.
    const formulario = texto(md.meta_form_name) ?? texto(md.meta_form_id);
    if (formulario) somar(formularios, formulario);
    const campanha = texto(md.meta_campaign_name) ?? texto(md.meta_campaign_id);
    if (campanha) somar(campanhas, campanha);
    const dia = porDia.get(diaNoFuso(l.created_at, fuso));
    if (dia) dia.leads++;
  }
  for (const ev of e.eventosDoQuiz) porDia.get(diaNoFuso(ev.created_at, fuso))?.quiz.push(ev);

  // As maiores origens e o resto somado: o gráfico precisa fechar com o total.
  const todas = maiores(origens, Infinity);
  const resto = todas.slice(MAIORES_ORIGENS).reduce((s, o) => s + o.value, 0);
  const sources = resto ? [...todas.slice(0, MAIORES_ORIGENS), { name: "Outras", value: resto }] : todas;

  // Comparar só quando os dados já existiam no começo do período anterior.
  const comparavel = !!e.primeiroLeadEm && Date.parse(e.primeiroLeadEm) <= Date.parse(e.janela.anteriorDesde) && e.anterior > 0;
  const total = e.leads.length;

  const visitantes = contarVisitantes(e.eventosDoQuiz, "start");
  const concluidos = contarVisitantes(e.eventosDoQuiz, "complete");

  const entregues = e.enviosAoCrm.filter((c) => c.status === "delivered" || c.status === "success").length;
  const falhas = e.enviosAoCrm.filter((c) => c.status === "failed" || c.status === "dead_letter").length;

  const capi = { sent: 0, pending: 0, failed: 0, deadLetter: 0, skipped: 0 };
  const origemDoClique = new Map<string, number>();
  const campanhaDoClique = new Map<string, number>();
  for (const c of e.cliques) {
    somar(origemDoClique, c.tracking?.utm_source || "Direto");
    if (c.tracking?.utm_campaign) somar(campanhaDoClique, c.tracking.utm_campaign);
    if (c.capi_status === "sent") capi.sent++;
    else if (c.capi_status === "skipped") capi.skipped++;
    else if (c.capi_status === "dead_letter") capi.deadLetter++;
    else if (c.capi_status === "retry" || c.capi_status === "failed") capi.failed++;
    else capi.pending++;
  }
  const comLead = e.cliques.filter((c) => !!c.lead_id).length;

  return {
    totalLeads: e.totalGeral,
    leadsThisPeriod: total,
    leadsPrevPeriod: e.anterior,
    leadsDelta: comparavel ? ((total - e.anterior) / e.anterior) * 100 : null,
    temperature: temperatura,
    hotLeads: temperatura.hot,
    quiz: { visitantes, concluidos, taxa: taxaDeConclusao(visitantes, concluidos) },
    metaLeads: e.metaProcessados,
    metaFalhas: e.metaComFalha,
    metaTopForms: maiores(formularios),
    metaTopCampaigns: maiores(campanhas),
    crm: {
      entregues,
      falhas,
      outros: e.enviosAoCrm.length - entregues - falhas,
      // Só o que teve desfecho entra na taxa: na fila ou ignorado não é falha nem entrega.
      taxa: entregues + falhas > 0 ? (entregues / (entregues + falhas)) * 100 : null,
    },
    dailySeries: e.janela.dias.map((date) => {
      const d = porDia.get(date)!;
      return { date, leads: d.leads, quiz: contarVisitantes(d.quiz, "complete") };
    }),
    sources,
    whatsapp: {
      clicks: e.cliques.length,
      leadsFromClicks: comLead,
      conversionRate: e.cliques.length > 0 ? (comLead / e.cliques.length) * 100 : null,
      topSources: maiores(origemDoClique),
      topCampaigns: maiores(campanhaDoClique),
      capi,
    },
    recentLeads: e.leads.slice(0, 8).map((l) => ({ ...l, origem: nomeDaOrigem(l) })),
  };
}

export type DashboardKpis = ReturnType<typeof calcularInicio>;
