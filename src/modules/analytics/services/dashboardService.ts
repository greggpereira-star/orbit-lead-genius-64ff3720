import { supabase } from '@/integrations/supabase/client';
import { lerTudo } from '@/lib/lerTudo';
import { calcularInicio, janelaDoPeriodo, type DashboardKpis, type EntradaDoInicio, type LeadDoInicio } from '../lib/inicio';

export type { DashboardKpis };

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Contagem sem trazer linhas. Erro vira exceção, não zero. */
async function contar(consulta: PromiseLike<{ count: number | null; error: { message: string } | null }>): Promise<number> {
  const { count, error } = await consulta;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export const dashboardService = {
  async getKpis(companyId: string, days = 30): Promise<DashboardKpis> {
    const banco = supabase as any;
    const janela = janelaDoPeriodo(Date.now(), days);
    const daEmpresa = (tabela: string, colunas: string, opcoes?: { count: 'exact'; head: true }) =>
      banco.from(tabela).select(colunas, opcoes).eq('company_id', companyId);
    const contagemDeLeads = () => daEmpresa('leads', 'id', { count: 'exact', head: true }).neq('status', 'archived');
    const eventosDaMeta = (status: string) =>
      daEmpresa('meta_lead_events', 'id', { count: 'exact', head: true }).eq('status', status).gte('created_at', janela.desde);

    const [leads, anterior, totalGeral, primeiro, eventosDoQuiz, metaProcessados, metaComFalha, enviosAoCrm, cliques] = await Promise.all([
      lerTudo<LeadDoInicio>((de, ate) =>
        daEmpresa('leads', 'id, name, source, utm_source, temperature, score, created_at, metadata')
          .neq('status', 'archived').gte('created_at', janela.desde)
          .order('created_at', { ascending: false }).order('id', { ascending: false }).range(de, ate)),
      contar(contagemDeLeads().gte('created_at', janela.anteriorDesde).lt('created_at', janela.anteriorAte)),
      contar(contagemDeLeads()),
      daEmpresa('leads', 'created_at').neq('status', 'archived').order('created_at', { ascending: true }).limit(1),
      lerTudo<EntradaDoInicio['eventosDoQuiz'][number]>((de, ate) =>
        daEmpresa('quiz_events', 'event_type, session_id, created_at').in('event_type', ['start', 'complete'])
          .gte('created_at', janela.desde).order('id').range(de, ate)),
      contar(eventosDaMeta('processed')),
      contar(eventosDaMeta('failed')),
      lerTudo<{ status: string | null }>((de, ate) =>
        daEmpresa('cvcrm_delivery_logs', 'status').gte('created_at', janela.desde).order('id').range(de, ate)),
      lerTudo<EntradaDoInicio['cliques'][number]>((de, ate) =>
        daEmpresa('whatsapp_click_events', 'lead_id, tracking, capi_status').gte('created_at', janela.desde).order('id').range(de, ate)),
    ]);
    if (primeiro.error) throw new Error(primeiro.error.message);

    return calcularInicio({
      janela,
      leads,
      anterior,
      totalGeral,
      primeiroLeadEm: primeiro.data?.[0]?.created_at ?? null,
      eventosDoQuiz,
      metaProcessados,
      metaComFalha,
      enviosAoCrm,
      cliques,
    });
  },
};
