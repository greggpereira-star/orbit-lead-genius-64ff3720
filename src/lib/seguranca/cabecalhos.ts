/**
 * Cabeçalhos de segurança e o que o endereço de uma empresa pode servir.
 * Usado pela entrada do servidor (`src/server.ts`).
 */
import { ROOT_DOMAIN } from "@/modules/quiz/lib/tenant";
import { ehEnderecoDeEmpresa } from "./origemDoCliente";

/** Páginas que os clientes incorporam nos próprios sites: podem entrar em iframe. */
const PAGINAS_INCORPORAVEIS = ["/q/", "/f/", "/embed-form/", "/chat-embed/", "/ir/"];

/** Fora destes caminhos, o endereço de uma empresa manda para o domínio principal. */
const SERVIDO_NO_ENDERECO_DA_EMPRESA = [
  ...PAGINAS_INCORPORAVEIS,
  "/api/",
  "/_serverFn",
  "/_server",
  "/assets/",
  "/privacy",
  "/terms",
  "/data-deletion",
];

export function redirecionamentoDoEnderecoDaEmpresa(request: Request): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  if (!ehEnderecoDeEmpresa(host)) return null;
  const caminho = url.pathname;
  const ehArquivo = /\.[a-z0-9]{2,11}$/i.test(caminho);
  if (ehArquivo || SERVIDO_NO_ENDERECO_DA_EMPRESA.some((p) => caminho.startsWith(p))) return null;
  return new Response(null, {
    status: 302,
    headers: { location: `https://${ROOT_DOMAIN}${caminho}${url.search}` },
  });
}

export function comCabecalhosDeSeguranca(request: Request, response: Response): Response {
  const caminho = new URL(request.url).pathname;
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  // Sem `includeSubDomains`: há endereços do domínio que este app não controla.
  headers.set("strict-transport-security", "max-age=15552000");

  const csp = ["object-src 'none'", "base-uri 'self'"];
  if (!PAGINAS_INCORPORAVEIS.some((p) => caminho.startsWith(p))) {
    csp.push("frame-ancestors 'self'");
    headers.set("x-frame-options", "SAMEORIGIN");
  }
  headers.set("content-security-policy", csp.join("; "));

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
