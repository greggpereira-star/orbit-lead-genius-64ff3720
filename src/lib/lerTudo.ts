const POR_PEDIDO = 1000;

/**
 * Lê tudo, de mil em mil: a API do banco corta em mil linhas sem avisar.
 * A consulta precisa de uma ordem fixa, senão uma linha pode repetir entre os blocos.
 * Erro do banco vira exceção — nunca uma lista vazia que a tela mostraria como zero.
 */
export async function lerTudo<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += POR_PEDIDO) {
    const { data, error } = await consulta(de, de + POR_PEDIDO - 1);
    if (error) throw new Error(error.message);
    linhas.push(...(data ?? []));
    if ((data?.length ?? 0) < POR_PEDIDO) return linhas;
  }
}
