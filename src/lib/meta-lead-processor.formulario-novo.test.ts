import { beforeEach, describe, expect, it, vi } from "vitest";

const getLeadForm = vi.fn();
vi.mock("./meta-graph.server", () => ({ getLeadForm: (...a: unknown[]) => getLeadForm(...a), fetchLead: vi.fn() }));

import { processMetaLeadEvent } from "./meta-lead-processor.server";

function adminFalso(formulario: Record<string, unknown> | null) {
  const gravados: Array<{ tabela: string; valores: Record<string, unknown> }> = [];
  const from = (tabela: string) => {
    const cadeia: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order", "limit", "like", "ilike", "update"]) cadeia[m] = () => cadeia;
    cadeia.maybeSingle = async () => ({
      data: tabela === "meta_lead_pages" ? { company_id: "C1", page_access_token: "tok" } : tabela === "meta_lead_forms" ? formulario : null,
      error: null,
    });
    cadeia.insert = (valores: Record<string, unknown>) => {
      gravados.push({ tabela, valores });
      return { error: null, select: () => ({ single: async () => ({ data: null, error: "parou aqui" }) }) };
    };
    return cadeia;
  };
  return { admin: { from }, gravados };
}

const entrada = { leadgenId: "L1", pageId: "P1", formId: "F9", rawPayload: {}, hydratedLead: { id: "L1", field_data: [] } as never };
const nomeNoLead = (g: Array<{ tabela: string; valores: Record<string, unknown> }>) =>
  (g.find((x) => x.tabela === "leads")?.valores.metadata as Record<string, unknown> | undefined)?.meta_form_name;

// Com chaves: o vitest executa o que o beforeEach devolve como limpeza.
beforeEach(() => {
  getLeadForm.mockReset();
});

describe("formulário ainda não cadastrado", () => {
  it("busca o nome na Meta, cadastra e grava no lead", async () => {
    getLeadForm.mockResolvedValue({ id: "F9", name: "Sol e Mar - Maior Intenção", status: "ACTIVE" });
    const { admin, gravados } = adminFalso(null);
    await processMetaLeadEvent(admin, entrada);
    expect(getLeadForm).toHaveBeenCalledWith("F9", "tok");
    expect(gravados.find((g) => g.tabela === "meta_lead_forms")?.valores).toMatchObject({ company_id: "C1", page_id: "P1", form_id: "F9", form_name: "Sol e Mar - Maior Intenção" });
    expect(nomeNoLead(gravados)).toBe("Sol e Mar - Maior Intenção");
  });
  it("se a Meta falhar, o lead entra com o nome genérico", async () => {
    getLeadForm.mockRejectedValue(new Error("fora do ar"));
    const { admin, gravados } = adminFalso(null);
    await processMetaLeadEvent(admin, entrada);
    expect(gravados.some((g) => g.tabela === "meta_lead_forms")).toBe(false);
    expect(nomeNoLead(gravados)).toBe("Meta Lead Ad");
  });
  it("formulário já cadastrado não consulta a Meta", async () => {
    const { admin, gravados } = adminFalso({ company_id: "C1", form_name: "Cadastrado", field_mapping: null, is_active: true });
    await processMetaLeadEvent(admin, entrada);
    expect(getLeadForm).not.toHaveBeenCalled();
    expect(nomeNoLead(gravados)).toBe("Cadastrado");
  });
});
