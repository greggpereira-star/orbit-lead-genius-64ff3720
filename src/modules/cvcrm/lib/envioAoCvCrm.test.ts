import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navegador = vi.hoisted(() => ({
  integracao: null as Record<string, unknown> | null,
  invoke: vi.fn(),
  leadsCriados: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    functions: { invoke: navegador.invoke },
    from: (tabela: string) => {
      const cadeia: Record<string, unknown> = {};
      cadeia.select = () => cadeia;
      cadeia.eq = () => cadeia;
      cadeia.maybeSingle = async () => ({ data: navegador.integracao, error: null });
      cadeia.insert = (valores: unknown) => {
        if (tabela === "leads") navegador.leadsCriados(valores);
        return { select: () => ({ single: async () => ({ data: { id: "L-TESTE" }, error: null }) }) };
      };
      return cadeia;
    },
  },
}));
vi.mock("@/modules/audit/services/healthService", () => ({ healthService: {} }));
vi.mock("@/lib/whatsapp-automation.server", () => ({ dispatchLeadWhatsApp: async () => undefined }));
vi.mock("@/lib/meta-attribution.server", () => ({ resolveAdAttribution: async () => null }));
vi.mock("@/lib/entry-stage.server", () => ({ resolveEntryStageId: async () => null }));

import { processMetaLeadEvent } from "@/lib/meta-lead-processor.server";
import { cvcrmService } from "../services/cvcrmService";
import { AVISO_SEM_INTEGRACAO, cvCrmConfigurado, enviarAoCvCrmSeConfigurado } from "./envioAoCvCrm";

const PRONTA = { is_active: true, connection_status: "connected" };
const NAO_PRONTAS: Array<[string, Record<string, unknown> | null]> = [
  ["sem cadastro", null],
  ["desligada", { is_active: false, connection_status: "connected" }],
  ["conexão que falhou", { is_active: true, connection_status: "failed" }],
  ["ainda validando", { is_active: true, connection_status: "validating" }],
];

function banco(
  integracao: Record<string, unknown> | null,
  opcoes: { erroDeLeitura?: string; resposta?: { data?: unknown; error?: unknown } } = {},
) {
  const invoke = vi.fn(async () => opcoes.resposta ?? { data: { success: true }, error: null });
  const from = () => {
    const cadeia: Record<string, unknown> = {};
    cadeia.select = () => cadeia;
    cadeia.eq = () => cadeia;
    cadeia.maybeSingle = async () =>
      opcoes.erroDeLeitura
        ? { data: null, error: { message: opcoes.erroDeLeitura } }
        : { data: integracao, error: null };
    return cadeia;
  };
  return { from, functions: { invoke }, invoke };
}

const envio = { empresaId: "C1", leadId: "L1" };
let registro: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  navegador.integracao = null;
  navegador.invoke.mockReset().mockResolvedValue({ data: { success: true }, error: null });
  navegador.leadsCriados.mockReset();
  registro = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => registro.mockRestore());

describe("envio automático", () => {
  it.each(NAO_PRONTAS)("não chama a função: %s", async (_nome, integracao) => {
    const b = banco(integracao);
    await expect(enviarAoCvCrmSeConfigurado(b, envio)).resolves.toBe("sem_integracao");
    expect(b.invoke).not.toHaveBeenCalled();
    expect(registro).not.toHaveBeenCalled();
  });

  it("envia quando a integração está ligada e conectada", async () => {
    const b = banco(PRONTA);
    await expect(enviarAoCvCrmSeConfigurado(b, { ...envio, origem: "meta_leadads" })).resolves.toBe("enviado");
    expect(b.invoke).toHaveBeenCalledWith("send-cvcrm-lead", {
      body: { lead_id: "L1", tenant_id: "C1", trace_id: expect.any(String), source: "meta_leadads" },
    });
  });

  it("falha ao ler a integração não envia, não lança e fica registrada", async () => {
    const b = banco(PRONTA, { erroDeLeitura: "banco fora" });
    await expect(enviarAoCvCrmSeConfigurado(b, envio)).resolves.toBe("falhou");
    expect(b.invoke).not.toHaveBeenCalled();
    expect(String(registro.mock.calls[0][0])).toContain("banco fora");
    await expect(cvCrmConfigurado(b, "C1")).rejects.toThrow("banco fora");
  });

  it.each([
    ["erro da chamada", { data: null, error: new Error("HTTP 500") }, "HTTP 500"],
    ["recusa com HTTP 200", { data: { success: false, error: "recusado" }, error: null }, "recusado"],
  ])("%s fica registrado sem lançar", async (_nome, resposta, trecho) => {
    await expect(enviarAoCvCrmSeConfigurado(banco(PRONTA, { resposta }), envio)).resolves.toBe("falhou");
    expect(String(registro.mock.calls[0][0])).toContain(trecho);
  });
});

describe("lead que chega da Meta", () => {
  async function receber(integracao: Record<string, unknown> | null) {
    const invoke = vi.fn(async () => ({ data: { success: true }, error: null }));
    const from = (tabela: string) => {
      const cadeia: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order", "limit", "like", "ilike", "update"]) cadeia[m] = () => cadeia;
      cadeia.maybeSingle = async () => ({
        data:
          tabela === "meta_lead_pages"
            ? { company_id: "C1", page_access_token: "tok" }
            : tabela === "meta_lead_forms"
              ? { company_id: "C1", form_name: "Cadastrado", field_mapping: null, is_active: true }
              : tabela === "cvcrm_integrations"
                ? integracao
                : null,
        error: null,
      });
      cadeia.insert = () => ({
        error: null,
        select: () => ({ single: async () => ({ data: { id: "LEAD1" }, error: null }) }),
      });
      return cadeia;
    };
    await processMetaLeadEvent({ from, functions: { invoke } } as never, {
      leadgenId: "LG1",
      pageId: "P1",
      formId: "F1",
      rawPayload: {},
      hydratedLead: { id: "LG1", field_data: [] } as never,
    });
    // O envio não é aguardado pelo processador.
    await new Promise((r) => setTimeout(r, 0));
    return invoke;
  }

  it("sem integração, não chama o envio", async () => {
    expect(await receber(null)).not.toHaveBeenCalled();
  });

  it("com integração, envia o lead gravado", async () => {
    const invoke = await receber(PRONTA);
    expect(invoke).toHaveBeenCalledWith("send-cvcrm-lead", {
      body: expect.objectContaining({ lead_id: "LEAD1", tenant_id: "C1", source: "meta_leadads" }),
    });
  });
});

describe("pelo painel", () => {
  it("sem integração, não envia nem cria o lead de teste", async () => {
    await expect(cvcrmService.sendTestLead("C1")).resolves.toEqual({ success: false, error: AVISO_SEM_INTEGRACAO });
    await expect(cvcrmService.syncLead("C1", "L1")).resolves.toEqual({ success: false, error: AVISO_SEM_INTEGRACAO });
    expect(navegador.leadsCriados).not.toHaveBeenCalled();
    expect(navegador.invoke).not.toHaveBeenCalled();
  });

  it("com integração, o teste cria o lead e envia", async () => {
    navegador.integracao = PRONTA;
    await expect(cvcrmService.sendTestLead("C1")).resolves.toMatchObject({ success: true });
    expect(navegador.leadsCriados).toHaveBeenCalledTimes(1);
    expect(navegador.invoke).toHaveBeenCalledTimes(1);
  });
});

describe("os outros caminhos passam pela mesma conferência", () => {
  it("o reenvio de uma falha confere antes de contar a tentativa", () => {
    const f = readFileSync("src/modules/cvcrm/services/dlq.functions.ts", "utf8");
    const conferencia = f.indexOf("cvCrmConfigurado(supabaseAdmin, data.companyId)");
    expect(conferencia).toBeGreaterThan(-1);
    expect(conferencia).toBeLessThan(f.indexOf(".update({ retry_count"));
  });

  it("a conclusão do quiz não chama a função por conta própria", () => {
    const f = readFileSync("src/routes/api/public/quiz-completed.ts", "utf8");
    expect(f).toContain("enviarAoCvCrmSeConfigurado(supabaseAdmin");
    expect(f).not.toContain("send-cvcrm-lead");
  });
});
