/**
 * Leitura e escrita dos parâmetros do endereço, no lugar do padrão do roteador.
 *
 * O padrão transforma tudo que parece número em número. Com `utm_content=12345`
 * o quiz respondia erro 500 (a validação espera texto) e um ID de campanha de 18
 * dígitos saía arredondado — inclusive no endereço reescrito pelo servidor.
 *
 * Só duas coisas mudam: parâmetro de rastreio é sempre texto, e número que não
 * cabe sem perder dígito fica como veio. O resto segue o padrão.
 */
import { defaultParseSearch, defaultStringifySearch } from "@tanstack/react-router";

const IDS_DE_CLIQUE = new Set([
  "fbclid",
  "gclid",
  "wbraid",
  "gbraid",
  "ttclid",
  "msclkid",
  "campaign_id",
  "adset_id",
  "ad_id",
]);

export const ehParametroDeRastreio = (chave: string) =>
  chave.startsWith("utm_") || IDS_DE_CLIQUE.has(chave);

/** "120215678901234567" e "007" mudam ao virar número; "30" não muda. */
const numeroQueMudaria = (valor: string) =>
  /^-?\d+(\.\d+)?$/.test(valor) && String(Number(valor)) !== valor;

export function lerParametros(busca: string): Record<string, unknown> {
  const lidos = defaultParseSearch(busca) as Record<string, unknown>;
  const crus = new URLSearchParams(busca.startsWith("?") ? busca.slice(1) : busca);
  for (const chave of new Set(crus.keys())) {
    // Parâmetro repetido: vale o primeiro.
    const valor = crus.get(chave) as string;
    if (ehParametroDeRastreio(chave) || numeroQueMudaria(valor)) lidos[chave] = valor;
  }
  return lidos;
}

export function escreverParametros(parametros: Record<string, unknown>): string {
  const saida = new URLSearchParams();
  for (const [chave, valor] of Object.entries(parametros)) {
    if (valor === undefined) continue;
    // O padrão poria aspas em texto que parece número (`%2212345%22`).
    if (typeof valor === "string" && (ehParametroDeRastreio(chave) || numeroQueMudaria(valor))) {
      saida.set(chave, valor);
      continue;
    }
    const padrao = new URLSearchParams(defaultStringifySearch({ [chave]: valor }).slice(1)).get(chave);
    if (padrao !== null) saida.set(chave, padrao);
  }
  const texto = saida.toString();
  return texto ? `?${texto}` : "";
}
