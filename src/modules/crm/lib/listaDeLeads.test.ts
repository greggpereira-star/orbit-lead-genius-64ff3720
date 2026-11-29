import { describe, expect, it } from "vitest";
import type { LeadRow } from "../services/leadService";
import {
  agruparPorChegada, chaveDoCanal, contarCom, diasNaEtapa, distribuir, filtrarLeads, grupoDeChegada,
  rotuloDoCanalDeOrigem, SEM_FILTRO,
} from "./listaDeLeads";

const AGORA = new Date(2026, 10, 28, 15, 0).getTime();
const quando = (horas: number) => new Date(AGORA - horas * 3_600_000).toISOString();

const lead = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, created_at: quando(1), source: "facebook", metadata: {}, assigned_to: null, ...extra }) as unknown as LeadRow;

const base = [
  lead("a", { stage_id: "novo", assigned_to: "eu" }),
  lead("b", { stage_id: "novo", source: "Facebook", created_at: quando(30), metadata: { meta_form_name: "Mar Azul" } }),
  lead("c", { stage_id: "ganho", source: "meta_leadads", created_at: quando(24 * 10), assigned_to: "outra", metadata: { meta_form_name: "Mar Azul" } }),
  lead("d", { stage_id: "novo", source: "Alt Quiz", metadata: { quiz_title: "Investidor" }, temperature: "hot" }),
];
const ctx = { agora: AGORA, usuarioId: "eu" };
const ids = (m: Partial<typeof SEM_FILTRO>) => filtrarLeads(base, { ...SEM_FILTRO, ...m }, ctx).map((l) => l.id);

describe("filtrar leads", () => {
  it("sem filtro devolve tudo", () => expect(ids({})).toEqual(["a", "b", "c", "d"]));
  it("período é janela corrida a partir de agora", () => {
    expect(ids({ periodo: "24h" })).toEqual(["a", "d"]);
    expect(ids({ periodo: "7d" })).toEqual(["a", "b", "d"]);
  });
  it("responsável: meus, sem responsável e uma pessoa", () => {
    expect(ids({ responsavel: "mine" })).toEqual(["a"]);
    expect(ids({ responsavel: "unassigned" })).toEqual(["b", "d"]);
    expect(ids({ responsavel: "outra" })).toEqual(["c"]);
    expect(filtrarLeads(base, { ...SEM_FILTRO, responsavel: "mine" }, { agora: AGORA, usuarioId: null })).toEqual([]);
  });
  it("canal ignora maiúsculas e origem acha formulário e quiz, qualquer que seja o canal", () => {
    expect(ids({ canal: "facebook" })).toEqual(["a", "b"]);
    expect(ids({ origem: "Mar Azul" })).toEqual(["b", "c"]);
    expect(ids({ origem: "Investidor" })).toEqual(["d"]);
  });
  it("temperatura só conta a gravada", () => expect(ids({ temperatura: "cold" })).toEqual([]));
  it("o contador de um clique respeita os outros filtros ligados", () => {
    expect(contarCom(base, { ...SEM_FILTRO, canal: "facebook" }, { etapa: "novo" }, ctx)).toBe(2);
    expect(contarCom(base, { ...SEM_FILTRO, etapa: "ganho" }, { etapa: "all" }, ctx)).toBe(4);
  });
});

describe("canais e origens", () => {
  it("dá nome legível", () => {
    expect(chaveDoCanal(base[1])).toBe("facebook");
    expect(rotuloDoCanalDeOrigem("meta_leadads")).toBe("Meta Lead Ads");
    expect(rotuloDoCanalDeOrigem("direct")).toBe("Direto");
    expect(rotuloDoCanalDeOrigem("facebook")).toBe("Facebook");
  });
  it("distribui do mais frequente ao menos e ignora vazio", () => {
    expect(distribuir(base, chaveDoCanal)[0]).toEqual({ valor: "facebook", n: 2 });
    expect(distribuir(base, () => null)).toEqual([]);
  });
});

describe("agrupar pela chegada", () => {
  it("usa o dia do calendário", () => {
    expect(grupoDeChegada(quando(14), AGORA)).toBe("Hoje");
    expect(grupoDeChegada(quando(16), AGORA)).toBe("Ontem");
    expect(grupoDeChegada(quando(24 * 5), AGORA)).toBe("Nos 7 dias anteriores");
    expect(grupoDeChegada(quando(24 * 20), AGORA)).toBe("Nos 30 dias anteriores");
    expect(grupoDeChegada(quando(24 * 90), AGORA)).toBe("Há mais de 30 dias");
  });
  it("junta vizinhos mantendo a ordem", () => {
    const g = agruparPorChegada([{ created_at: quando(1) }, { created_at: quando(2) }, { created_at: quando(30) }], AGORA);
    expect(g.map((x) => [x.titulo, x.leads.length])).toEqual([["Hoje", 2], ["Ontem", 1]]);
  });
  it("dias na etapa cai para a chegada quando a etapa não tem data", () => {
    expect(diasNaEtapa(lead("x", { created_at: quando(50) }), AGORA)).toBe(2);
    expect(diasNaEtapa(lead("y", { created_at: quando(500), stage_entered_at: quando(1) }), AGORA)).toBe(0);
  });
});
