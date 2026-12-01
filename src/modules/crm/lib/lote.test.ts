import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { efeitosDaMudanca, emLotes, emParalelo, regrasQuePodemDisparar } from "./lote";

const rotulo = (a: string) => a;
const regra = (nome: string, acoes: string[], condicoes: object[] = []) => ({ nome, acoes, condicoes });

describe("ações em lote", () => {
  it("divide em lotes sem perder item", () => {
    expect(emLotes([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(emLotes([], 2)).toEqual([]);
  });

  it("respeita o limite de pedidos simultâneos e não para na primeira falha", async () => {
    let ativos = 0;
    let pico = 0;
    const andamento: number[] = [];
    const r = await emParalelo(
      [1, 2, 3, 4, 5, 6],
      2,
      async (n) => {
        pico = Math.max(pico, ++ativos);
        await new Promise((ok) => setTimeout(ok, 2));
        ativos--;
        if (n === 3) throw new Error("recusado");
      },
      (f) => andamento.push(f),
    );
    expect(pico).toBe(2);
    expect(r.ok).toHaveLength(5);
    expect(r.falhas.map((f) => [f.item, f.erro.message])).toEqual([[3, "recusado"]]);
    expect(andamento.at(-1)).toBe(6);
  });

  it("tira da lista só a regra que certamente não vale para o destino", () => {
    const regras = [
      regra("outra etapa", ["etiquetar"], [{ campo: "etapa", operador: "igual", valor: "Ganho" }]),
      regra("esta etapa", ["etiquetar"], [{ campo: "etapa", operador: "igual", valor: "Proposta" }]),
      regra("depende do lead", ["etiquetar"], [{ campo: "score", operador: "maior", valor: 10 }]),
      regra("sem ação", []),
    ];
    expect(regrasQuePodemDisparar(regras, "Proposta").map((r) => r.nome)).toEqual(["esta etapa", "depende do lead"]);
  });

  it("avisa mensagem a cliente, conversões e webhooks", () => {
    const e = efeitosDaMudanca({
      quantos: 80,
      etapa: { name: "Proposta", kind: "open" },
      mapa: { meta_event_name: "QualifiedLead", google_conversion_action: "x", whatsapp_label: null },
      regras: [regra("Boas-vindas", ["enviar_template"])],
      webhooks: 2,
      rotuloDaAcao: rotulo,
    });
    expect(e.enviaMensagem).toBe(true);
    expect(e.precisaDeCiencia).toBe(true);
    expect(e.linhas).toHaveLength(4);
  });

  it("etapa sem efeito externo não pede confirmação marcada", () => {
    const e = efeitosDaMudanca({
      quantos: 3,
      etapa: { name: "Em atendimento", kind: "open" },
      mapa: null,
      regras: [],
      webhooks: null,
      rotuloDaAcao: rotulo,
    });
    expect(e).toEqual({ linhas: [], enviaMensagem: false, precisaDeCiencia: false });
  });

  it("cada movimento passa pelo ponto único de escrita e espera o envio da venda", () => {
    const servico = readFileSync("src/modules/crm/services/loteService.ts", "utf8");
    expect(servico).toContain("moveLeadToStage({");
    expect(servico).toContain("aguardarVenda: true");
    expect(servico).not.toMatch(/\.update\(\{\s*stage_id/);
  });
  it("o menu e a ficha colocam o lead no topo da etapa", () => {
    for (const a of ["KanbanBoard", "EtapaDoLead"]) {
      const fonte = readFileSync(`src/modules/crm/components/${a}.tsx`, "utf8");
      expect(fonte).not.toContain("boardOrder: 0,");
      expect(fonte).toContain("boardOrder: newLeadBoardOrder(),");
    }
  });
});
