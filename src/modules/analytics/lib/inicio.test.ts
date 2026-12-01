import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calcularInicio, diaNoFuso, inicioDoDia, janelaDoPeriodo, type EntradaDoInicio, type LeadDoInicio } from "./inicio";

// 01/12/2026 às 10h em São Paulo.
const AGORA = Date.parse("2026-12-01T13:00:00Z");
const lead = (id: string, quando: string, extra: Partial<LeadDoInicio> = {}): LeadDoInicio => ({
  id, name: id, source: "quiz", temperature: null, score: null, created_at: quando, metadata: null, ...extra,
});
const entrada = (p: Partial<EntradaDoInicio> = {}): EntradaDoInicio => ({
  janela: janelaDoPeriodo(AGORA, 7), leads: [], anterior: 0, totalGeral: 0, primeiroLeadEm: null,
  eventosDoQuiz: [], metaProcessados: 0, metaComFalha: 0, enviosAoCrm: [], cliques: [], ...p,
});

describe("dias do Início", () => {
  it("o dia vira à meia-noite de São Paulo, não às 21h", () => {
    expect(diaNoFuso("2026-12-01T02:30:00Z")).toBe("2026-11-30");
    expect(diaNoFuso("2026-12-01T03:00:00Z")).toBe("2026-12-01");
    expect(inicioDoDia("2026-12-01").toISOString()).toBe("2026-12-01T03:00:00.000Z");
  });
  it("7 dias são 7 dias de calendário contando hoje, e o anterior vai até a mesma hora", () => {
    const j = janelaDoPeriodo(AGORA, 7);
    expect(j.dias).toEqual(["2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01"]);
    expect(j.desde).toBe("2026-11-25T03:00:00.000Z");
    expect(j.anteriorDesde).toBe("2026-11-18T03:00:00.000Z");
    expect(j.anteriorAte).toBe("2026-11-24T13:00:00.000Z");
  });
  it("o gráfico soma o mesmo que o cartão, inclusive o primeiro dia e a noite", () => {
    const r = calcularInicio(entrada({ leads: [lead("a", "2026-11-25T03:00:00Z"), lead("b", "2026-12-01T02:00:00Z"), lead("c", "2026-12-01T12:00:00Z")] }));
    expect(r.dailySeries.reduce((s, d) => s + d.leads, 0)).toBe(r.leadsThisPeriod);
    expect(r.dailySeries.find((d) => d.date === "2026-11-30")!.leads).toBe(1);
  });
});

describe("números do Início", () => {
  it("não compara sem um período anterior completo", () => {
    const base = { leads: [lead("a", "2026-11-30T12:00:00Z")], anterior: 2 };
    expect(calcularInicio(entrada({ ...base, primeiroLeadEm: "2026-11-20T00:00:00Z" })).leadsDelta).toBeNull();
    expect(calcularInicio(entrada({ ...base, primeiroLeadEm: "2026-10-01T00:00:00Z" })).leadsDelta).toBe(-50);
    expect(calcularInicio(entrada({ ...base, anterior: 0, primeiroLeadEm: "2026-10-01T00:00:00Z" })).leadsDelta).toBeNull();
  });
  it("quiz: conclusão sobre visitantes por sessão, e sem visitante não há taxa", () => {
    expect(calcularInicio(entrada()).quiz.taxa).toBeNull();
    const ev = (event_type: string, session_id: string) => ({ event_type, session_id, created_at: "2026-11-30T12:00:00Z" });
    const r = calcularInicio(entrada({ eventosDoQuiz: [ev("start", "1"), ev("start", "1"), ev("start", "2"), ev("start", "3"), ev("start", "4"), ev("complete", "1")] }));
    expect(r.quiz).toEqual({ visitantes: 4, concluidos: 1, taxa: 25 });
  });
  it("CRM sem envio não é 0%; fila e ignorado ficam fora da taxa", () => {
    expect(calcularInicio(entrada()).crm.taxa).toBeNull();
    const r = calcularInicio(entrada({ enviosAoCrm: [{ status: "delivered" }, { status: "failed" }, { status: "skipped" }, { status: "queued" }] }));
    expect(r.crm).toEqual({ entregues: 1, falhas: 1, outros: 2, taxa: 50 });
  });
  it("formulário da Meta conta qualquer que seja a origem escrita; origem junta maiúsculas e fecha no total", () => {
    const leads = [
      lead("a", "2026-11-30T12:00:00Z", { source: "Facebook", metadata: { meta_form_name: "Form A" } }),
      lead("b", "2026-11-30T12:00:00Z", { source: "facebook", metadata: { meta_form_name: "Form A" } }),
      lead("c", "2026-11-30T12:00:00Z", { source: "meta", metadata: { meta_form_id: "123", meta_campaign_name: "Campanha" } }),
      ...["a1", "a2", "a3", "a4", "a5"].map((s) => lead(s, "2026-11-30T12:00:00Z", { source: s })),
    ];
    const r = calcularInicio(entrada({ leads }));
    expect(r.metaTopForms).toEqual([{ name: "Form A", value: 2 }, { name: "123", value: 1 }]);
    expect(r.metaTopCampaigns).toEqual([{ name: "Campanha", value: 1 }]);
    expect(r.sources[0]).toEqual({ name: "Facebook", value: 2 });
    expect(r.sources.at(-1)!.name).toBe("Outras");
    expect(r.sources.reduce((s, o) => s + o.value, 0)).toBe(leads.length);
  });
  it("temperatura sem classificação não vira frio; sem clique não há conversão", () => {
    const r = calcularInicio(entrada({ leads: [lead("a", "2026-11-30T12:00:00Z"), lead("b", "2026-11-30T12:00:00Z", { temperature: "hot" })] }));
    expect(r.temperature).toEqual({ hot: 1, warm: 0, cold: 0, semClassificacao: 1 });
    expect(r.whatsapp.conversionRate).toBeNull();
  });
});

describe("leitura do banco no Início", () => {
  const servico = readFileSync("src/modules/analytics/services/dashboardService.ts", "utf8");
  it("lê além de mil linhas e não transforma erro em zero", () => {
    expect(servico.match(/lerTudo</g)!.length).toBeGreaterThanOrEqual(4);
    expect(servico).not.toContain("?? []");
    expect(servico).toContain("if (error) throw new Error(error.message);");
  });
  it("a tela mostra a falha e não zeros", () => {
    const tela = readFileSync("src/routes/_app.dashboard.tsx", "utf8");
    expect(tela).toContain("Não deu para ler os números.");
    expect(tela).not.toMatch(/\?\? 0\}/);
  });
});
