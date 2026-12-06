import type { QuizBlock } from "../types";
import { resolveScope } from "./variables";

/** Limites para o que chega do navegador na rota pública de conclusão. */
export const LIMITES_ENTRADA = {
  corpoBytes: 20_000,
  nome: 100,
  variaveis: 40,
  chave: 40,
  valor: 200,
} as const;

export function limitarNome(nome: unknown): string {
  return typeof nome === "string" ? nome.trim().slice(0, LIMITES_ENTRADA.nome) : "";
}

/** Só texto, no máximo N pares, chave e valor curtos. O resto é descartado. */
export function limitarVariaveis(vars: unknown): Record<string, string> {
  if (!vars || typeof vars !== "object" || Array.isArray(vars)) return {};
  const saida: Record<string, string> = Object.create(null);
  let n = 0;
  for (const [k, v] of Object.entries(vars as Record<string, unknown>)) {
    if (n >= LIMITES_ENTRADA.variaveis) break;
    if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") continue;
    if (k.length === 0 || k.length > LIMITES_ENTRADA.chave) continue;
    saida[k] = String(v).slice(0, LIMITES_ENTRADA.valor);
    n += 1;
  }
  return { ...saida };
}

/** UUID ou id curto de sessão. Recusa lixo e textos enormes. */
export function sessaoValida(s: unknown): s is string {
  return typeof s === "string" && /^[\w-]{8,64}$/.test(s);
}

/**
 * Texto que vai para dentro de uma mensagem enviada pelo número da empresa.
 * Sem links e sem quebra de linha: quem responde o quiz não escolhe um endereço
 * nem monta um parágrafo na boca da empresa.
 */
export function textoSeguroParaMensagem(valor: unknown): string {
  return String(valor ?? "")
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "")
    .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|app|me|link|ly|gl|br|co|xyz|top|site|online|club|info|biz|dev|page|click|store|shop)(?:\/\S*)?/gi, "")
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, LIMITES_ENTRADA.valor);
}

/**
 * Variáveis da mensagem da faixa, montadas NO SERVIDOR a partir das respostas
 * gravadas do lead e do schema publicado. Antes vinham do corpo da requisição,
 * e qualquer pessoa podia mandar o texto que quisesse para sair no WhatsApp da
 * empresa.
 */
export function variaveisDoLead(
  blocos: QuizBlock[],
  respostas: Record<string, unknown> | null | undefined,
): Record<string, string> {
  if (!respostas) return {};
  const escopo = resolveScope(blocos, respostas);
  return limitarVariaveis(
    Object.fromEntries(Object.entries(escopo).map(([k, v]) => [k, textoSeguroParaMensagem(v)])),
  );
}
