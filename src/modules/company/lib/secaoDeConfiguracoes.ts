/**
 * Qual seção das configurações o endereço atual representa. A raiz só vale para
 * ela mesma; nas demais vence o prefixo mais longo (`/settings/conexoes/123`).
 */
export function secaoDoEndereco(secoes: string[], caminho: string): string {
  const limpo = (c: string) => c.replace(/\/+$/, "") || "/";
  const alvo = limpo(caminho);
  const achada = secoes
    .filter((s) => {
      const base = limpo(s);
      return base === "/settings" ? alvo === base : alvo === base || alvo.startsWith(`${base}/`);
    })
    .sort((a, b) => b.length - a.length)[0];
  return achada ?? "";
}
