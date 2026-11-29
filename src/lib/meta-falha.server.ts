/**
 * Quando um lead da Meta não entra, alguém precisa saber — e saber por quê.
 *
 * O motivo era gravado como "[object Object]" (o erro do banco é um objeto
 * simples) e nada avisava: o lead de 08/10 ficou sete semanas parado.
 */
import { marcarConexaoRevogada, motivoDaRevogacao, tokenMorreu } from "./meta-token-state.server";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function textoDoErro(erro: unknown): string {
  if (erro instanceof Error) return erro.message;
  if (typeof erro === "string") return erro;
  const e = erro as { message?: unknown; details?: unknown; code?: unknown } | null;
  const partes = [e?.message, e?.details, e?.code ? `código ${e.code}` : null].filter(
    (p): p is string => typeof p === "string" && p.trim() !== "",
  );
  if (partes.length) return partes.join(" · ");
  try {
    return JSON.stringify(erro) ?? "erro sem descrição";
  } catch {
    return "erro sem descrição";
  }
}

/**
 * Avisa donos e administradores no sino. Um aviso por empresa por dia e por tipo:
 * com o acesso derrubado, cem leads falhando são uma causa, não cem avisos.
 * Nunca lança: avisar não pode esconder a falha original.
 */
export async function avisarFalhaDeLead(
  admin: any,
  companyId: string,
  erro: unknown,
  agora: Date = new Date(),
): Promise<void> {
  try {
    const semAcesso = tokenMorreu(erro);
    if (semAcesso) await marcarConexaoRevogada(admin, companyId, erro);

    const { data: equipe } = await admin
      .from("memberships")
      .select("user_id, role")
      .eq("company_id", companyId)
      .in("role", ["owner", "admin"]);
    if (!equipe?.length) return;

    const dia = agora.toISOString().slice(0, 10);
    const aviso = semAcesso
      ? {
          title: "A Meta desconectou",
          body: `${motivoDaRevogacao(erro)} Reconecte para voltar a receber leads.`,
          dedup_key: `meta-token:${companyId}:${dia}`,
        }
      : {
          title: "Há lead da Meta que não entrou",
          body: `${textoDoErro(erro).slice(0, 200)} — o sistema tenta de novo sozinho; veja em Meta Lead Ads.`,
          dedup_key: `meta-falha:${companyId}:${dia}`,
        };
    const { error } = await admin.from("team_notifications").upsert(
      (equipe as Array<{ user_id: string }>).map((m) => ({ company_id: companyId, user_id: m.user_id, ...aviso })),
      { onConflict: "user_id,dedup_key", ignoreDuplicates: true },
    );
    if (error) throw new Error(error.message);
  } catch (falha) {
    console.error(JSON.stringify({ scope: "meta-falha", msg: "aviso_nao_enviado", company_id: companyId, erro: textoDoErro(falha) }));
  }
}
