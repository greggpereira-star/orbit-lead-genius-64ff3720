/**
 * Quem pode receber um lead ou uma tarefa.
 *
 * O navegador não consegue montar essa lista: a regra do banco só deixa cada pessoa ler o próprio
 * vínculo. O servidor monta, e entrega o e-mail apenas a quem administra a equipe.
 */
export interface Responsavel {
  userId: string;
  nome: string;
  email: string | null;
  papel: string | null;
}

export function montarResponsaveis(
  vinculos: { user_id: string; role: string | null }[],
  perfis: { id: string; full_name: string | null; email: string | null }[],
  comEmail: boolean,
): Responsavel[] {
  const porId = new Map(perfis.map((p) => [p.id, p]));
  return vinculos
    .map((v) => {
      const p = porId.get(v.user_id);
      return {
        userId: v.user_id,
        // Sem nome preenchido, o começo do e-mail identifica melhor que um código.
        nome: p?.full_name?.trim() || p?.email?.split("@")[0] || "Sem nome",
        email: comEmail ? (p?.email ?? null) : null,
        papel: v.role,
      };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
