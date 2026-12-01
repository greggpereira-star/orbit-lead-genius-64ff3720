/**
 * O que dizer quando o "Resetar dados" falha.
 *
 * Erro com código veio do banco, que desfaz a transação inteira: nada saiu.
 * Sem código (queda de rede, servidor fora) não dá para saber se chegou a apagar.
 */
export function avisoDeFalhaAoResetar(erro: unknown): string {
  const codigo = (erro as { code?: unknown } | null)?.code;
  if (codigo === "42501") return "Você não tem permissão para apagar os dados deste quiz. Nada foi apagado.";
  if (typeof codigo === "string" && codigo) return "Não foi possível apagar os dados. Nada foi apagado.";
  return "O servidor não confirmou. Recarregue a página para ver se os dados foram apagados.";
}
