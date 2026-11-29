/**
 * Quando a pessoa preencheu o formulário, lido do evento guardado.
 *
 * Quem reprocessa um evento antigo precisa passar essa data adiante; sem ela o
 * lead recuperado nasce com a data de hoje e cai no dia errado nos relatórios.
 */
export function dataDoPreenchimento(rawPayload: unknown, recebidoEm: string): string {
  const bruto = rawPayload as {
    value?: { created_time?: unknown };
    lead?: { created_time?: unknown };
  } | null;

  // Webhook: segundos desde 1970. Importação: texto ISO vindo da Graph API.
  const doWebhook = Number(bruto?.value?.created_time);
  if (Number.isFinite(doWebhook) && doWebhook > 0) {
    return new Date(doWebhook * 1000).toISOString();
  }
  const daImportacao = bruto?.lead?.created_time;
  if (typeof daImportacao === "string") {
    const d = new Date(daImportacao);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return recebidoEm;
}
