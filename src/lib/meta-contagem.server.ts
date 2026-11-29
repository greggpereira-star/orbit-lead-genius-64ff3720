/**
 * Contagens da tela de Meta Lead Ads, feitas no banco.
 *
 * A tabela mostrava `meta_lead_forms.leads_count`, campo que a sincronização nunca
 * pede à Meta: dava 0 em todos, com centenas de leads na lista. O topo contava
 * recebidos e falhas dentro dos 25 últimos eventos: os recebidos nunca passavam de
 * 25, e uma falha mais antiga sumia da tela.
 */

/** `null` quando a contagem falha: um 0 diria que não houve nenhum. */
async function contarEventos(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  companyId: string,
  situacao: "processed" | "failed",
): Promise<number | null> {
  // `head` conta no banco sem trazer linha: sem o teto da lista de eventos recentes.
  const { count, error } = await admin
    .from("meta_lead_events")
    .select("id", { count: "exact", head: true })
    .eq("company_id", companyId)
    .eq("status", situacao);
  return error ? null : (count ?? null);
}

/** Total de leads que a Meta entregou e entraram no sistema. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const contarLeadsRecebidos = (admin: any, companyId: string) =>
  contarEventos(admin, companyId, "processed");

/** Eventos que falharam na gravação: os que o "Tentar de novo" reprocessa. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const contarEventosComFalha = (admin: any, companyId: string) =>
  contarEventos(admin, companyId, "failed");

/** `null` quando a contagem falha: um 0 diria que o formulário não recebeu ninguém. */
export async function contarLeadsPorFormulario(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  companyId: string,
  formIds: string[],
): Promise<Map<string, number | null>> {
  const pares = await Promise.all(
    formIds.map(async (formId) => {
      // `head` conta no banco sem trazer linha; vale também acima do teto de 1.000.
      const { count, error } = await admin
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("company_id", companyId)
        .eq("metadata->>meta_form_id", formId)
        // Mesmo recorte da tela de Leads, para os dois números baterem.
        .neq("status", "archived");
      return [formId, error ? null : (count ?? null)] as const;
    }),
  );
  return new Map(pares);
}
