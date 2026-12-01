import { describe, expect, it } from "vitest";
import { etapaDeEntrada, filtrarPorDono, montarFila, type DadosDaFila, type LeadDaFila } from "./filaDeAtendimento";

const AGORA = Date.parse("2026-12-01T12:00:00Z");
const h = (horas: number) => new Date(AGORA - horas * 3_600_000).toISOString();
const lead = (id: string, horas: number, extra: Partial<LeadDaFila> = {}): LeadDaFila => ({ id, created_at: h(horas), stage_id: "novo", ...extra });
const etapas = [
  { id: "novo", kind: "open", is_entry: true, order_index: 0 },
  { id: "atendendo", kind: "open", order_index: 1 },
];
const dados = (p: Partial<DadosDaFila<LeadDaFila>>): DadosDaFila<LeadDaFila> => ({
  leads: [], etapas, comContato: new Set(), conversas: [], respostaDaEquipe: new Map(), chats: [], tarefas: [], ...p,
});
const ids = (f: { lead: { id: string } }[]) => f.map((i) => i.lead.id);

describe("fila de atendimento", () => {
  it("ordena por urgência: esperando, tarefa vencida, sem contato", () => {
    const fila = montarFila(
      dados({
        leads: [lead("sem", 1), lead("tarefa", 50), lead("espera", 80, { stage_id: "atendendo" })],
        conversas: [{ id: "c1", lead_id: "espera", status: "open", last_inbound_at: h(2) }],
        tarefas: [{ lead_id: "tarefa", body: "ligar", scheduled_for: h(3) }],
      }),
      AGORA,
    );
    expect(fila.map((i) => [i.lead.id, i.motivo])).toEqual([["espera", "esperando"], ["tarefa", "tarefa"], ["sem", "sem_contato"]]);
    expect(fila[0].conversaId).toBe("c1");
    expect(fila[1].tarefa).toBe("ligar");
  });

  it("resposta de pessoa depois da mensagem do cliente tira da espera e do sem contato", () => {
    const base = {
      leads: [lead("a", 5)],
      conversas: [{ id: "c", lead_id: "a", status: "open", last_inbound_at: h(3) }],
    };
    expect(montarFila(dados({ ...base, respostaDaEquipe: new Map([["c", h(1)]]) }), AGORA)).toEqual([]);
    // Resposta ANTES da última mensagem do cliente: ele voltou a esperar.
    expect(montarFila(dados({ ...base, respostaDaEquipe: new Map([["c", h(4)]]) }), AGORA)[0].motivo).toBe("esperando");
  });

  it("conversa resolvida e tarefa no futuro não entram", () => {
    const fila = montarFila(
      dados({
        leads: [lead("a", 5, { stage_id: "atendendo" })],
        conversas: [{ id: "c", lead_id: "a", status: "resolved", last_inbound_at: h(1) }],
        tarefas: [{ lead_id: "a", body: "x", scheduled_for: h(-5) }],
      }),
      AGORA,
    );
    expect(fila).toEqual([]);
  });

  it("sem contato: só etapa de entrada ou sem etapa, sem registro e não arquivado", () => {
    const fila = montarFila(
      dados({
        leads: [lead("novo", 1), lead("semEtapa", 2, { stage_id: null }), lead("movido", 3, { stage_id: "atendendo" }), lead("registrado", 4), lead("arquivado", 5, { status: "archived" })],
        comContato: new Set(["registrado"]),
      }),
      AGORA,
    );
    expect(ids(fila)).toEqual(["novo", "semEtapa"]);
  });

  it("a ordem escolhida vale só para quem está sem contato", () => {
    const d = dados({ leads: [lead("velho", 100), lead("novo", 1)] });
    expect(ids(montarFila(d, AGORA, "recentes"))).toEqual(["novo", "velho"]);
    expect(ids(montarFila(d, AGORA, "antigos"))).toEqual(["velho", "novo"]);
  });

  it("chat do site com mensagem não lida também é espera", () => {
    const fila = montarFila(dados({ leads: [lead("a", 5)], chats: [{ lead_id: "a", status: "open", unread_agent: 2, last_message_at: h(1) }] }), AGORA);
    expect(fila[0].motivo).toBe("esperando");
  });

  it("filtra por dono e acha a etapa de entrada sem marcação", () => {
    const fila = montarFila(dados({ leads: [lead("meu", 1, { assigned_to: "eu" }), lead("livre", 2)] }), AGORA);
    expect(ids(filtrarPorDono(fila, "meus", "eu"))).toEqual(["meu"]);
    expect(ids(filtrarPorDono(fila, "sem", "eu"))).toEqual(["livre"]);
    expect(etapaDeEntrada([{ id: "b", kind: "open", order_index: 2 }, { id: "a", kind: "open", order_index: 1 }])?.id).toBe("a");
  });

  it("quem já foi respondido no chat do site não está sem contato", () => {
    const fila = montarFila(dados({ leads: [lead("a", 5)], chats: [{ lead_id: "a", status: "open", unread_agent: 0, last_message_at: h(1), respondido: true }] }), AGORA);
    expect(fila).toEqual([]);
  });
});
