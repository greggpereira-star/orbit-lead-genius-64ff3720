/**
 * Onde o código escrito por uma empresa pode rodar.
 *
 * A sessão do painel mora no `localStorage`, que é separado por endereço. Script
 * do cliente no endereço do painel leria a sessão de qualquer pessoa logada que
 * abrisse o link. Por isso ele só roda no endereço próprio da empresa
 * (`empresa.altleadflow.com.br`), onde o painel não abre e nenhum login é guardado.
 */
import { parseSubdomain } from "@/modules/quiz/lib/tenant";

export const CHAVE_DA_SESSAO = "enterprise-auth-v1";

export function ehEnderecoDeEmpresa(host?: string | null): boolean {
  const atual = host ?? (typeof window === "undefined" ? null : window.location.hostname);
  return parseSubdomain(atual) !== null;
}

/** Apaga um login que tenha ficado guardado no endereço de uma empresa. */
export const LIMPAR_SESSAO_NO_ENDERECO_DA_EMPRESA = `try{localStorage.removeItem(${JSON.stringify(CHAVE_DA_SESSAO)})}catch(e){}`;

export function descartarSessaoNoEnderecoDaEmpresa(): boolean {
  if (typeof window === "undefined" || !ehEnderecoDeEmpresa()) return false;
  try {
    window.localStorage.removeItem(CHAVE_DA_SESSAO);
  } catch {
    // Navegador sem armazenamento: não há sessão para apagar.
  }
  return true;
}
