/**
 * Quem pode o quê numa empresa, conferido no SERVIDOR.
 *
 * O middleware só prova que há uma sessão válida; não diz de quem são os dados.
 * Funções que usam a chave de serviço (ignora RLS) precisam desta conferência:
 * sem ela, qualquer usuário logado agia sobre outra empresa informando o id, e
 * um usuário só de leitura desligava a captação da própria.
 */
import { podeAdministrar, podeAtender } from "./whatsapp/papeis";

export type Exigencia = "ver" | "atender" | "administrar";

export const SEM_PERMISSAO = "Sem permissão para esta empresa.";
export const SO_ADMINISTRADOR = "Apenas dono ou administrador pode fazer isso.";

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function exigirPapel(
  admin: any,
  userId: string,
  companyId: string,
  quem: Exigencia,
): Promise<void> {
  const { data } = await admin
    .from("memberships")
    .select("role")
    .eq("user_id", userId)
    .eq("company_id", companyId)
    .maybeSingle();
  if (!data) throw new Error(SEM_PERMISSAO);
  const papel = String(data.role ?? "");
  const ok = quem === "ver" || (quem === "administrar" ? podeAdministrar(papel) : podeAtender(papel));
  if (!ok) throw new Error(SEM_PERMISSAO);
}

/**
 * A empresa do usuário no Meta (primeiro vínculo, sem ordem — a mesma escolha da
 * tela e das conexões já gravadas) e o papel nela. Papel desconhecido = `viewer`.
 */
export async function empresaEPapel(admin: any, userId: string): Promise<{ companyId: string; role: string }> {
  const { data: mem } = await admin
    .from("memberships")
    .select("company_id")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();
  if (!mem?.company_id) throw new Error("Usuário sem empresa vinculada.");
  const { data: papel } = await admin
    .from("memberships")
    .select("role")
    .eq("user_id", userId)
    .eq("company_id", mem.company_id)
    .limit(1)
    .maybeSingle();
  return { companyId: mem.company_id as string, role: String(papel?.role ?? "viewer") };
}

/** Para tudo o que muda a captação: devolve a empresa só a quem a administra. */
export async function empresaQueAdministra(admin: any, userId: string): Promise<string> {
  const { companyId, role } = await empresaEPapel(admin, userId);
  if (!podeAdministrar(role)) throw new Error(SO_ADMINISTRADOR);
  return companyId;
}
