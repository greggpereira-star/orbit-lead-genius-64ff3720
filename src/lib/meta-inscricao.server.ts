/**
 * A marca "recebendo leads" de uma página é a cópia de um fato que mora na Meta:
 * se o nosso app está inscrito em `leadgen` nela. Gravar a página sem perguntar
 * deixou a tela dizendo "desligado" enquanto os leads chegavam (29/11/2026).
 */
import { listPageSubscribedApps } from "./meta-graph.server";

/**
 * Lê a inscrição na Meta e acerta a marca. Devolve o que a Meta disse, ou `null`
 * quando não dá para saber — e aí não mexe em nada: um palpite aqui faria a tela
 * mentir para um dos lados.
 */
export async function conferirInscricao(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  alvo: { companyId: string; pageId: string; pageAccessToken: string },
  appId: string | undefined = process.env.META_APP_ID?.trim(),
): Promise<boolean | null> {
  if (!appId) return null;
  try {
    const apps = await listPageSubscribedApps(alvo.pageId, alvo.pageAccessToken);
    const inscrita = apps.some((a) => a.id === appId && (a.subscribed_fields ?? []).includes("leadgen"));
    // Só grava quando muda: assim a data da inscrição não anda a cada conferência.
    const { error } = await admin
      .from("meta_lead_pages")
      .update({ subscribed: inscrita, subscribed_at: inscrita ? new Date().toISOString() : null })
      .eq("company_id", alvo.companyId)
      .eq("page_id", alvo.pageId)
      .eq("subscribed", !inscrita);
    return error ? null : inscrita;
  } catch {
    return null;
  }
}
