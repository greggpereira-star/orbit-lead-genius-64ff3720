import { beforeEach, describe, expect, it, vi } from "vitest";

const pedidos: [number, number][] = [];
let totalNoBanco = 0;
const filtros: unknown[][] = [];

vi.mock("@/lib/supabase", () => {
  const consulta = () => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "neq", "is", "or", "order"]) q[m] = () => q;
    q.filter = (...a: unknown[]) => { filtros.push(a); return q; };
    q.eq = (...a: unknown[]) => { filtros.push(["eq", ...a]); return q; };
    q.range = (de: number, ate: number) => {
      pedidos.push([de, ate]);
      const n = Math.max(0, Math.min(ate + 1, totalNoBanco) - de);
      return Promise.resolve({ data: Array.from({ length: n }, (_, i) => ({ id: String(de + i) })), error: null });
    };
    return q;
  };
  return { supabase: { from: () => consulta() } };
});

import { listLeads } from "./leadService";

beforeEach(() => { pedidos.length = 0; filtros.length = 0; });

describe("lista de leads acima do teto do banco", () => {
  it("pede blocos até vir um incompleto e devolve todos", async () => {
    totalNoBanco = 2350;
    const todos = await listLeads("empresa");
    expect(todos).toHaveLength(2350);
    expect(new Set(todos.map((l) => l.id)).size).toBe(2350);
    expect(pedidos).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });
  it("com poucos leads faz um pedido só", async () => {
    totalNoBanco = 12;
    expect(await listLeads("empresa")).toHaveLength(12);
    expect(pedidos).toEqual([[0, 999]]);
  });
  it("o filtro de formulário usa só o id do formulário, não o canal gravado", async () => {
    totalNoBanco = 1;
    await listLeads("empresa", { metaFormId: "F1" });
    expect(filtros).toContainEqual(["metadata->>meta_form_id", "eq", "F1"]);
    expect(filtros).not.toContainEqual(["eq", "source", "meta_leadads"]);
  });
});
