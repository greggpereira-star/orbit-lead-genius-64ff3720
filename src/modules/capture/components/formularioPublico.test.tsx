import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PublicFormRenderer } from "./PublicFormRenderer";

const falsos = vi.hoisted(() => ({
  formulario: null as unknown,
  envios: [] as Array<{ sessionId: string }>,
  resposta: { success: true } as { success: boolean },
  rascunhos: {} as Record<string, { status: string; answers: object; current_step_index: number }>,
}));

vi.mock("../services/formService", () => ({
  formService: { getPublicForm: async () => falsos.formulario },
}));
vi.mock("../services/captureService", () => ({
  captureService: {
    submitPublicForm: async (p: { sessionId: string }) => {
      falsos.envios.push(p);
      return falsos.resposta;
    },
  },
}));
vi.mock("../services/partialSubmissionService", () => ({
  partialSubmissionService: {
    getPartial: async (_s: string, _f: string, id: string) => falsos.rascunhos[id] ?? null,
    savePartial: async () => {},
    clearLocal: () => {},
  },
}));
vi.mock("@/modules/tracking/usePixelTracking", () => ({ usePixelTracking: () => ({ trackLead: () => {} }) }));
vi.mock("@/core/tracking/tracker", () => ({ tracker: { getTrackingParams: () => ({}) } }));

const campo = (id: string, step: string) => ({ id, name: id, label: id, type: "text", required: false, step_id: step, sort_order: 0 });
const emEtapas = {
  id: "F1",
  name: "Teste",
  slug: "teste",
  type: "multi_step",
  settings: { submit_label: "Enviar", success_message: "ok" },
  form_steps: [1, 2, 3].map((n) => ({ id: `s${n}`, title: `Etapa ${n}`, sort_order: n })),
  form_fields: [campo("a", "s1"), campo("b", "s2"), campo("c", "s3")],
};

let raiz: Root;
let caixa: HTMLDivElement;
const passar = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
const texto = () => caixa.textContent ?? "";
const botao = (rotulo: string) =>
  [...caixa.querySelectorAll("button")].find((b) => b.textContent?.trim() === rotulo)!;
const tocar = async (rotulo: string) => {
  await act(async () => botao(rotulo).click());
  await passar();
};
/** O que o navegador faz ao apertar Enter num campo. */
const enter = async () => {
  await act(async () => caixa.querySelector("form")!.requestSubmit());
  await passar();
};

async function abrir() {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    raiz.render(
      <QueryClientProvider client={cliente}>
        <PublicFormRenderer slug="teste" />
      </QueryClientProvider>,
    ),
  );
  await passar();
  await passar();
}
async function fechar() {
  await act(async () => raiz.unmount());
  caixa.remove();
}
async function preencherAteEnviar() {
  await enter();
  await enter();
  await enter();
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  falsos.formulario = emEtapas;
  falsos.envios = [];
  falsos.resposta = { success: true };
  falsos.rascunhos = {};
});
afterEach(fechar);

describe("formulário em etapas", () => {
  it("Voltar volta uma etapa e nunca envia", async () => {
    await abrir();
    await tocar("Próximo");
    await tocar("Próximo");
    expect(texto()).toContain("Passo 3 de 3");
    expect(botao("Voltar").getAttribute("type")).toBe("button");
    await tocar("Voltar");
    expect(texto()).toContain("Passo 2 de 3");
    expect(falsos.envios).toHaveLength(0);
  });
  it("Enter avança; só a última etapa envia, uma vez", async () => {
    await abrir();
    await enter();
    expect(texto()).toContain("Passo 2 de 3");
    expect(falsos.envios).toHaveLength(0);
    await enter();
    await enter();
    expect(falsos.envios).toHaveLength(1);
    expect(texto()).toContain("Tudo certo!");
  });
});

describe("um preenchimento por envio", () => {
  it("a segunda pessoa no mesmo aparelho não reusa a sessão da primeira", async () => {
    await abrir();
    await preencherAteEnviar();
    await fechar();
    await abrir();
    await preencherAteEnviar();
    expect(falsos.envios).toHaveLength(2);
    expect(falsos.envios[1].sessionId).not.toBe(falsos.envios[0].sessionId);
  });
  it("se o envio falhar, a nova tentativa usa a mesma sessão e não duplica", async () => {
    falsos.resposta = { success: false };
    await abrir();
    await preencherAteEnviar();
    await enter();
    expect(falsos.envios).toHaveLength(2);
    expect(falsos.envios[1].sessionId).toBe(falsos.envios[0].sessionId);
  });
  it("sessão antiga de envio já concluído é abandonada", async () => {
    localStorage.setItem("lf_session_teste", "antiga");
    falsos.rascunhos.antiga = { status: "completed", answers: {}, current_step_index: 2 };
    await abrir();
    await preencherAteEnviar();
    expect(falsos.envios[0].sessionId).not.toBe("antiga");
    expect(localStorage.getItem("lf_session_teste")).toBeNull();
  });
  it("rascunho antigo ainda em andamento continua podendo ser retomado", async () => {
    localStorage.setItem("lf_session_teste", "antiga");
    falsos.rascunhos.antiga = { status: "in_progress", answers: {}, current_step_index: 1 };
    await abrir();
    expect(texto()).toContain("Continuar de onde parou?");
    await tocar("Continuar");
    expect(texto()).toContain("Passo 2 de 3");
    await enter();
    await enter();
    expect(falsos.envios[0].sessionId).toBe("antiga");
  });
});
