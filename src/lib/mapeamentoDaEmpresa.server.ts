/**
 * Confere que tudo o que o mapeamento de formulário aponta é DA EMPRESA de quem
 * salva. O mapeamento é gravado com a chave de serviço, que ignora a segurança
 * por linha; sem esta conferência, um administrador podia pôr no mapeamento o
 * responsável, a etapa ou o funil de outra empresa e os leads dela passavam a
 * ser atribuídos fora do próprio painel.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

export interface MapeamentoParaConferir {
  id?: string | null;
  form_id: string;
  stage_id?: string | null;
  assigned_to?: string | null;
  pipeline_id?: string | null;
  qualification_rules?: Array<{ action: string; param?: unknown }>;
}

export const MAPEAMENTO_DE_OUTRA_EMPRESA = "O mapeamento aponta para algo que não é desta empresa.";

function idsDe(valores: Array<unknown>): string[] {
  const ids = new Set<string>();
  for (const v of valores) {
    if (v === null || v === undefined || v === "") continue;
    if (typeof v !== "string" || !UUID.test(v)) throw new Error(MAPEAMENTO_DE_OUTRA_EMPRESA);
    ids.add(v.toLowerCase());
  }
  return [...ids];
}

export async function conferirMapeamentoDaEmpresa(
  admin: Admin,
  companyId: string,
  m: MapeamentoParaConferir,
): Promise<void> {
  const regras = m.qualification_rules ?? [];
  const etapas = idsDe([m.stage_id, ...regras.filter((r) => r.action === "set_stage").map((r) => r.param)]);
  const pessoas = idsDe([m.assigned_to, ...regras.filter((r) => r.action === "set_assigned_to").map((r) => r.param)]);

  if (etapas.length) {
    const { data, error } = await admin.from("stages").select("id").eq("company_id", companyId).in("id", etapas);
    if (error) throw new Error(error.message);
    const achadas = new Set((data ?? []).map((r: { id: string }) => r.id.toLowerCase()));
    if (etapas.some((e) => !achadas.has(e))) throw new Error(MAPEAMENTO_DE_OUTRA_EMPRESA);
  }

  if (pessoas.length) {
    const { data, error } = await admin.from("memberships").select("user_id").eq("company_id", companyId).in("user_id", pessoas);
    if (error) throw new Error(error.message);
    const achadas = new Set((data ?? []).map((r: { user_id: string }) => r.user_id.toLowerCase()));
    if (pessoas.some((p) => !achadas.has(p))) throw new Error(MAPEAMENTO_DE_OUTRA_EMPRESA);
  }

  // O mapeamento que está sendo editado tem de ser desta empresa e deste formulário.
  if (m.id) {
    const { data, error } = await admin
      .from("meta_form_mappings")
      .select("id, pipeline_id")
      .eq("id", m.id)
      .eq("company_id", companyId)
      .eq("form_id", m.form_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error(MAPEAMENTO_DE_OUTRA_EMPRESA);
  }

  // Não existe tabela de funis para conferir o id; só vale o que já estava gravado
  // neste formulário da empresa (a tela não envia `pipeline_id`).
  if (m.pipeline_id) {
    const { data, error } = await admin
      .from("meta_form_mappings")
      .select("pipeline_id")
      .eq("company_id", companyId)
      .eq("form_id", m.form_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data || data.pipeline_id !== m.pipeline_id) throw new Error(MAPEAMENTO_DE_OUTRA_EMPRESA);
  }
}
