import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { ehEnderecoDeEmpresa } from "./origemDoCliente";
import { comCabecalhosDeSeguranca, redirecionamentoDoEnderecoDaEmpresa } from "./cabecalhos";
import { documentoIsolado, SANDBOX_DO_HTML } from "@/modules/quiz/lib/htmlIsolado";
import { getVideoEmbed } from "@/modules/quiz/lib/videoEmbed";
import { idsValidos } from "@/core/tracking/pixels";

const ler = (p: string) => readFileSync(p, "utf8");
const pedido = (url: string, method = "GET") =>
  new Request(url, { method, headers: { host: new URL(url).host } });

describe("onde o código do cliente pode rodar", () => {
  it("só no subdomínio de uma empresa", () => {
    expect(ehEnderecoDeEmpresa("empresa.altleadflow.com.br")).toBe(true);
    for (const host of [
      "altleadflow.com.br",
      "www.altleadflow.com.br",
      "supabase-api.altleadflow.com.br",
      "localhost",
      "empresa.altleadflow.com.br.exemplo.com",
      "a.b.altleadflow.com.br",
    ]) {
      expect(ehEnderecoDeEmpresa(host), host).toBe(false);
    }
  });

  it("player não injeta HTML cru nem roda script fora do subdomínio", () => {
    for (const arquivo of [
      "src/modules/quiz/components/QuizPlayer.tsx",
      "src/modules/quiz/components/QuizPreview.tsx",
    ]) {
      expect(ler(arquivo), arquivo).not.toMatch(/dangerouslySetInnerHTML=\{\{\s*__html:\s*block/);
    }
    const player = ler("src/modules/quiz/components/QuizPlayer.tsx");
    const funcao = player.slice(player.indexOf("function executarScriptDoBloco"));
    expect(funcao.indexOf("ehEnderecoDeEmpresa()")).toBeGreaterThan(0);
    expect(funcao.indexOf("ehEnderecoDeEmpresa()")).toBeLessThan(funcao.indexOf("new Function"));
    expect(ler("src/routes/q.$slug.tsx")).toContain("customHeadScript: ehEnderecoDeEmpresa(host)");
  });

  it("os dois clientes do navegador não guardam login no subdomínio", () => {
    expect(ler("src/integrations/supabase/client.ts")).toContain("persistSession: !enderecoDeEmpresa");
    expect(ler("src/core/infrastructure/supabase-factory.ts")).toContain(
      "persistSession: !descartarSessaoNoEnderecoDaEmpresa()",
    );
  });

  it("o iframe do HTML não herda a origem da página", () => {
    expect(SANDBOX_DO_HTML).toContain("allow-scripts");
    expect(SANDBOX_DO_HTML).not.toContain("allow-same-origin");
    expect(documentoIsolado("<h2>Oi</h2>", { cor: "red}</style><x>" })).not.toContain("<x>");
  });
});

describe("endereços digitados pelo autor", () => {
  it("vídeo não aceita javascript: nem data:", () => {
    expect(getVideoEmbed("javascript:alert(1)")).toBeNull();
    expect(getVideoEmbed(" JavaScript:alert(1)")).toBeNull();
    expect(getVideoEmbed("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(getVideoEmbed("https://player.exemplo.com/1")?.kind).toBe("iframe");
    expect(getVideoEmbed("https://youtu.be/abcdefg")?.src).toBe("https://www.youtube.com/embed/abcdefg");
  });

  it("ID de pixel fora do formato é ignorado", () => {
    expect(idsValidos({ metaPixelId: "123456789012345", googleConversionId: "aw-123456789" })).toMatchObject({
      metaPixelId: "123456789012345",
      googleConversionId: "AW-123456789",
    });
    expect(idsValidos({ metaPixelId: "1'); x(", googleConversionId: "GTM-ABC123" })).toMatchObject({
      metaPixelId: undefined,
      googleConversionId: undefined,
    });
  });
});

describe("cabeçalhos e subdomínio no servidor", () => {
  const cabecalhos = (url: string) =>
    comCabecalhosDeSeguranca(pedido(url), new Response("ok")).headers;

  it("painel não entra em iframe; páginas incorporáveis entram", () => {
    for (const caminho of ["/", "/login", "/dashboard", "/quizzes"]) {
      const h = cabecalhos(`https://altleadflow.com.br${caminho}`);
      expect(h.get("x-frame-options"), caminho).toBe("SAMEORIGIN");
      expect(h.get("content-security-policy"), caminho).toContain("frame-ancestors 'self'");
    }
    for (const caminho of ["/q/a", "/f/a", "/embed-form/1", "/chat-embed/1"]) {
      const h = cabecalhos(`https://altleadflow.com.br${caminho}`);
      expect(h.get("x-frame-options"), caminho).toBeNull();
      expect(h.get("content-security-policy"), caminho).not.toContain("frame-ancestors");
      expect(h.get("x-content-type-options"), caminho).toBe("nosniff");
      expect(h.get("strict-transport-security"), caminho).toContain("max-age=");
    }
  });

  it("subdomínio manda o painel para o domínio principal", () => {
    const r = redirecionamentoDoEnderecoDaEmpresa(pedido("https://empresa.altleadflow.com.br/login?x=1"));
    expect(r?.status).toBe(302);
    expect(r?.headers.get("location")).toBe("https://altleadflow.com.br/login?x=1");
    expect(redirecionamentoDoEnderecoDaEmpresa(pedido("https://empresa.altleadflow.com.br/"))?.status).toBe(302);
    for (const caminho of ["/q/a", "/assets/x.js", "/sdk.js", "/api/public/quiz-completed", "/_serverFn/abc"]) {
      expect(redirecionamentoDoEnderecoDaEmpresa(pedido(`https://empresa.altleadflow.com.br${caminho}`)), caminho).toBeNull();
    }
    expect(redirecionamentoDoEnderecoDaEmpresa(pedido("https://altleadflow.com.br/login"))).toBeNull();
  });
});
