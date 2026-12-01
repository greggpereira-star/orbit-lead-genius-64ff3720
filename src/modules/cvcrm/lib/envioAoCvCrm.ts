/**
 * O envio ao CV CRM só é tentado quando a empresa tem a integração ligada e com
 * a conexão validada. Sem isso, cada lead gerava uma chamada que só podia falhar.
 */
export const AVISO_SEM_INTEGRACAO = "A integração com o CV CRM não está configurada.";

/**
 * Cliente do Supabase, do navegador ou do servidor. Os tipos gerados não descrevem
 * as colunas desta tabela, por isso o `any`.
 */
type Banco = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Lança quando a leitura falha: "não sei" é diferente de "não está configurada". */
export async function cvCrmConfigurado(banco: Banco, empresaId: string): Promise<boolean> {
  const { data, error } = await banco
    .from("cvcrm_integrations")
    .select("is_active, connection_status")
    .eq("company_id", empresaId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.is_active === true && data.connection_status === "connected";
}

export type ResultadoDoEnvio = "enviado" | "sem_integracao" | "falhou";

/**
 * Envio automático de um lead que acabou de entrar. Nunca lança, para o CRM não
 * derrubar a captação; a falha vai para o registro do servidor, sem dados do lead.
 */
export async function enviarAoCvCrmSeConfigurado(
  banco: Banco,
  envio: { empresaId: string; leadId: string; origem?: string },
): Promise<ResultadoDoEnvio> {
  try {
    if (!(await cvCrmConfigurado(banco, envio.empresaId))) return "sem_integracao";
    const { data, error } = await banco.functions.invoke("send-cvcrm-lead", {
      body: {
        lead_id: envio.leadId,
        tenant_id: envio.empresaId,
        trace_id: crypto.randomUUID(),
        ...(envio.origem ? { source: envio.origem } : {}),
      },
    });
    if (error) throw error;
    // A função responde 200 com `success: false` quando ela mesma não consegue enviar.
    if (data?.success === false) throw new Error(data.error ?? "o CV CRM recusou o envio");
    return "enviado";
  } catch (erro) {
    console.error(
      JSON.stringify({
        scope: "cvcrm",
        msg: "envio_falhou",
        company_id: envio.empresaId,
        lead_id: envio.leadId,
        erro: erro instanceof Error ? erro.message : String(erro),
      }),
    );
    return "falhou";
  }
}
