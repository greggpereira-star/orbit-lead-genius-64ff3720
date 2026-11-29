import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nomeDaConexao, nomeDoEnvio } from "./lib/rotulos";

const estado = vi.hoisted(() => ({
  papel: null as string | null,
  tabelas: [] as string[],
  falha: false,
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opcoes: unknown) => ({ options: opcoes }),
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/modules/cvcrm/services/dlq.functions", () => ({ reprocessCvcrmDlqEntry: vi.fn() }));
vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({
    company: { id: "c1", name: "Empresa" },
    membership: estado.papel ? { role: estado.papel } : null,
    state: "READY",
    traceId: "t",
    user: { name: "Pessoa" },
  }),
}));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (tabela: string) => {
      estado.tabelas.push(tabela);
      const resposta = estado.falha
        ? { data: null, error: { message: "sem conexão" } }
        : { data: [], error: null };
      const consulta: Record<string, unknown> = {
        then: (ok: (r: unknown) => unknown) => Promise.resolve(resposta).then(ok),
        maybeSingle: () => Promise.resolve({ data: null, error: null }),
      };
      for (const m of ["select", "eq", "is", "order", "limit"]) consulta[m] = () => consulta;
      return consulta;
    },
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root;
let caixa: HTMLDivElement;

async function abrir(): Promise<string> {
  const { Route } = await import("@/routes/_app.observability");
  const Tela = (Route as unknown as { options: { component: () => ReactNode } }).options.component;
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    raiz.render(
      <QueryClientProvider client={cliente}>
        <Tela />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  return caixa.textContent ?? "";
}

beforeEach(() => {
  estado.papel = null;
  estado.tabelas = [];
  estado.falha = false;
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
});
afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
});

describe("saúde do sistema", () => {
  it.each(["member", "viewer"])("%s vê o aviso de tela restrita e nada é consultado", async (papel) => {
    estado.papel = papel;
    const texto = await abrir();
    expect(texto).toContain("Tela restrita");
    expect(texto).not.toContain("Fila de falhas");
    expect(estado.tabelas).toEqual([]);
  });

  it("enquanto o papel não chega, não nega nem consulta", async () => {
    const texto = await abrir();
    expect(texto).toContain("Conferindo seu acesso");
    expect(texto).not.toContain("Tela restrita");
    expect(estado.tabelas).toEqual([]);
  });

  it.each(["owner", "admin"])("%s vê a tela em português", async (papel) => {
    estado.papel = papel;
    const texto = await abrir();
    expect(texto).toContain("Saúde do sistema");
    expect(texto).toContain("Fila de falhas");
    expect(texto).not.toMatch(/Observability|Dead Letter|Retry Queue|No critical/);
    expect(estado.tabelas.length).toBeGreaterThan(0);
  });

  it("falha de leitura não é mostrada como tudo normal", async () => {
    estado.papel = "owner";
    estado.falha = true;
    const texto = await abrir();
    expect(texto).toContain("Não foi possível carregar estes dados");
    expect(texto).not.toContain("Nenhuma falha pendente");
    expect(texto).not.toContain("Normal");
  });

  it("o reenvio confere o papel no servidor antes de tocar nos dados", () => {
    const f = readFileSync("src/modules/cvcrm/services/dlq.functions.ts", "utf8");
    const conferencia = f.indexOf("exigirPapel(supabaseAdmin, context.userId, data.companyId, 'administrar')");
    expect(conferencia).toBeGreaterThan(-1);
    expect(conferencia).toBeLessThan(f.indexOf(".from('cvcrm_dead_letter_queue')"));
  });

  it("código desconhecido aparece como veio", () => {
    expect(nomeDoEnvio("dead_letter")).toBe("Na fila de falhas");
    expect(nomeDaConexao("outro_estado")).toBe("outro_estado");
  });
});
