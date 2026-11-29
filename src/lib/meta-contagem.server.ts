/**
 * Quantos leads de cada formulário estão no sistema.
 *
 * A tela mostrava `meta_lead_forms.leads_count`, campo que a sincronização nunca
 * pede à Meta: dava 0 em todos, com centenas de leads na lista.
 */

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
