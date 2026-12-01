import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { NumeroHeroi } from '@/components/ui/numero-heroi';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  TrendingUp, TrendingDown, Megaphone, ArrowUpRight, MessageSquare,
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from 'recharts';
import { useAuth } from '@/core/auth/hooks/useAuth';
import { dashboardService } from '@/modules/analytics/services/dashboardService';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/dashboard')({
  head: () => ({
    meta: [
      { title: 'Dashboard Executivo — Alt LeadFlow' },
      { name: 'description', content: 'KPIs consolidados de leads, quiz, Meta Ads e integrações CRM.' },
    ],
  }),
  component: DashboardPage,
});

const RANGES = [
  { label: '7d', days: 7 },
  { label: '30d', days: 30 },
  { label: '90d', days: 90 },
] as const;

const pct = (n: number) => `${n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
/** "2026-11-30" vira "30/11". */
const diaCurto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

const PIE_COLORS = [
  'var(--primary)',
  'oklch(0.68 0.19 145)',
  'oklch(0.75 0.15 80)',
  'oklch(0.65 0.23 300)',
  'oklch(0.59 0.23 27)',
  'oklch(0.7 0.14 220)',
];

function DashboardPage() {
  const { company } = useAuth();
  const companyId = company?.id;
  const [days, setDays] = useState<number>(30);

  const { data, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['dashboard', companyId, days],
    queryFn: () => dashboardService.getKpis(companyId as string, days),
    enabled: !!companyId,
    staleTime: 60_000,
  });
  // Sem dado ainda é espera, nunca zero.
  const isLoading = !data && !isError;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="titulo-da-tela text-2xl font-bold tracking-tight">Dashboard Executivo</h1>
          <p className="text-sm text-muted-foreground">
            Visão consolidada de leads, quiz e integrações — últimos {days} dias.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-md border bg-card p-1">
            {RANGES.map((r) => (
              <button
                key={r.days}
                onClick={() => setDays(r.days)}
                className={cn(
                  'rounded px-3 py-1.5 text-xs font-medium transition max-md:min-h-11 max-md:min-w-11',
                  days === r.days ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
          <Button asChild size="sm" variant="outline">
            <Link to="/leads"><ArrowUpRight className="h-4 w-4 mr-1" />Ver leads</Link>
          </Button>
        </div>
      </div>

      {isError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[13px] border border-destructive/40 bg-destructive/10 p-[13px] text-sm">
          <span>
            {data ? 'Não deu para atualizar os números; abaixo estão os da última leitura.' : 'Não deu para ler os números.'}{' '}
            <span className="text-muted-foreground">{(error as Error).message}</span>
          </span>
          <Button size="sm" variant="outline" onClick={() => void refetch()} disabled={isFetching}>Tentar de novo</Button>
        </div>
      )}

      {(data || isLoading) && (
      <>
      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-[13px] lg:grid-cols-4 lg:gap-4 [&>*]:min-w-0">
        <KpiCard
          title="Leads no período"
          value={data ? data.leadsThisPeriod : null}
          delta={data?.leadsDelta}
          hint={data ? `Total geral: ${data.totalLeads}${data.leadsDelta === null ? ' · sem período anterior completo para comparar' : ''}` : undefined}
        />
        <KpiCard
          title="Leads quentes 🔥"
          value={data ? data.hotLeads : null}
          hint={data ? `Mornos: ${data.temperature.warm} · Frios: ${data.temperature.cold} · Sem classificação: ${data.temperature.semClassificacao}` : undefined}
        />
        <KpiCard
          title="Conclusão do quiz"
          value={data ? (data.quiz.taxa === null ? '—' : pct(data.quiz.taxa)) : null}
          hint={data ? (data.quiz.visitantes === 0 ? 'Nenhum visitante no período' : `${data.quiz.concluidos} de ${data.quiz.visitantes} visitantes concluíram`) : undefined}
        />
        <KpiCard
          title="CRM entregue"
          value={data ? (data.crm.taxa === null ? '—' : pct(data.crm.taxa)) : null}
          hint={
            !data
              ? undefined
              : data.crm.entregues + data.crm.falhas + data.crm.outros === 0
                ? 'Nenhum envio ao CV.CRM no período'
                : [`${data.crm.entregues} ${data.crm.entregues === 1 ? 'entregue' : 'entregues'}`, `${data.crm.falhas} ${data.crm.falhas === 1 ? 'falha' : 'falhas'}`, data.crm.outros ? `${data.crm.outros} sem desfecho` : null].filter(Boolean).join(' · ')
          }
        />
      </div>

      {/* Séries e origens */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Leads e quizzes por dia</CardTitle>
            <CardDescription>Horário de São Paulo; hoje ainda está em andamento</CardDescription>
          </CardHeader>
          <CardContent className="h-[300px]">
            {isLoading || !data ? (
              <Skeleton className="w-full h-full" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.dailySeries}>
                  <defs>
                    <linearGradient id="gLeads" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gSubs" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="oklch(0.68 0.19 145)" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="oklch(0.68 0.19 145)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={diaCurto} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip
                    labelFormatter={(d) => diaCurto(String(d))}
                    contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}
                  />
                  <Area type="monotone" dataKey="leads" name="Leads" stroke="var(--primary)" fill="url(#gLeads)" strokeWidth={2} />
                  <Area type="monotone" dataKey="quiz" name="Quiz concluído" stroke="oklch(0.68 0.19 145)" fill="url(#gSubs)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Origem dos leads</CardTitle>
            <CardDescription>Distribuição por canal</CardDescription>
          </CardHeader>
          <CardContent className="h-[300px]">
            {isLoading || !data ? (
              <Skeleton className="w-full h-full" />
            ) : data.sources.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-muted-foreground">Sem dados</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.sources} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90} paddingAngle={2}>
                    {data.sources.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* WhatsApp + Meta + Leads recentes */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><MessageSquare className="h-4 w-4 text-[#25D366]" />WhatsApp</CardTitle>
            <CardDescription>Cliques, conversão em lead e envio para Meta CAPI</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-muted-foreground">Cliques</p>
                <div className="text-2xl font-bold">{data ? data.whatsapp.clicks : '—'}</div>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Viraram lead</p>
                <div className="text-2xl font-bold">{data ? data.whatsapp.leadsFromClicks : '—'}</div>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Conversão</p>
                <div className="text-2xl font-bold text-[var(--sucesso)]">
                  {data?.whatsapp.conversionRate == null ? '—' : pct(data.whatsapp.conversionRate)}
                </div>
              </div>
            </div>

            {data && (
              <div className="pt-3 border-t grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-1.5">Top origens (utm_source)</p>
                  {data.whatsapp.topSources.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Sem dados</p>
                  ) : data.whatsapp.topSources.map((s) => (
                    <div key={s.name} className="flex items-center justify-between text-xs py-0.5">
                      <span className="truncate">{s.name}</span>
                      <Badge variant="outline" className="ml-2">{s.value}</Badge>
                    </div>
                  ))}
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-1.5">Top campanhas</p>
                  {data.whatsapp.topCampaigns.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Sem dados</p>
                  ) : data.whatsapp.topCampaigns.map((s) => (
                    <div key={s.name} className="flex items-center justify-between text-xs py-0.5">
                      <span className="truncate">{s.name}</span>
                      <Badge variant="outline" className="ml-2">{s.value}</Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {data && (
              <div className="pt-3 border-t">
                <p className="text-xs font-medium text-muted-foreground mb-1.5">Meta CAPI (Conversions API)</p>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  <Badge variant="outline" className="bg-[var(--sucesso-suave)] border-[var(--sucesso-borda)]">Enviados: {data.whatsapp.capi.sent}</Badge>
                  <Badge variant="outline">Pendentes: {data.whatsapp.capi.pending}</Badge>
                  <Badge variant="outline" className="bg-[var(--aviso-suave)] border-[var(--aviso-borda)]">Nova tentativa: {data.whatsapp.capi.failed}</Badge>
                  <Badge variant="outline" className="bg-destructive/10 border-destructive/30">Falha definitiva: {data.whatsapp.capi.deadLetter}</Badge>
                  <Badge variant="outline" className="text-muted-foreground">Sem integração: {data.whatsapp.capi.skipped}</Badge>
                </div>
              </div>
            )}

            <Button asChild variant="link" className="px-0">
              <Link to="/settings/widgets">Instalar widget <ArrowUpRight className="h-3 w-3 ml-1" /></Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Megaphone className="h-4 w-4" />Meta Lead Ads</CardTitle>
            <CardDescription>Leads recebidos no período</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <div className="text-3xl font-bold">{data ? data.metaLeads : '—'}</div>
              <p className="text-xs text-muted-foreground mt-1">Processados, vindos do Facebook e do Instagram</p>
              {!!data?.metaFalhas && (
                <p className="mt-1 text-xs font-medium text-destructive">{data.metaFalhas} com falha no período</p>
              )}
            </div>

            {data && (
              <div className="pt-2 border-t">
                <p className="text-xs font-medium text-muted-foreground mb-1.5">Top formulários</p>
                {data.metaTopForms.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Sem dados</p>
                ) : data.metaTopForms.map((s) => (
                  <div key={s.name} className="flex items-center justify-between text-xs py-0.5">
                    <span className="truncate" title={s.name}>{s.name}</span>
                    <Badge variant="outline" className="ml-2">{s.value}</Badge>
                  </div>
                ))}
              </div>
            )}

            {data && data.metaTopCampaigns.length > 0 && (
              <div className="pt-2 border-t">
                <p className="text-xs font-medium text-muted-foreground mb-1.5">Top campanhas</p>
                {data.metaTopCampaigns.map((s) => (
                  <div key={s.name} className="flex items-center justify-between text-xs py-0.5">
                    <span className="truncate font-mono" title={s.name}>{s.name}</span>
                    <Badge variant="outline" className="ml-2">{s.value}</Badge>
                  </div>
                ))}
              </div>
            )}

            <Button asChild variant="link" className="px-0">
              <Link to="/integrations/meta">Configurar integração <ArrowUpRight className="h-3 w-3 ml-1" /></Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Leads recentes</CardTitle>
              <CardDescription>Últimas capturas no período</CardDescription>
            </div>
            <Button asChild size="sm" variant="ghost"><Link to="/leads">Ver todos</Link></Button>
          </CardHeader>
          <CardContent>
            {!data ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
              </div>
            ) : data?.recentLeads.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">Sem leads no período.</p>
            ) : (
              <div className="divide-y divide-border">
                {data!.recentLeads.map((l) => (
                  <div key={l.id} className="flex items-center justify-between py-2.5">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{l.name ?? 'Sem nome'}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {l.origem} · {new Date(l.created_at).toLocaleString('pt-BR')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {typeof l.score === 'number' && <Badge variant="outline">{l.score}</Badge>}
                      {l.temperature && <TemperatureBadge t={l.temperature} />}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      </>
      )}
    </div>
  );
}

interface KpiCardProps {
  title: string;
  value: number | string | null;
  /** `null` = sem base para comparar. */
  delta?: number | null;
  hint?: string;
}

function KpiCard({ title, value, delta, hint }: KpiCardProps) {
  return (
    <Card>
      {/* O ícone sai do cabeçalho e some: ele repetia o que o rótulo já diz, e
          com um por cartão viravam cinco manchas de cor disputando com os
          próprios números. A cor fica na variação, que é onde carrega estado. */}
      <CardContent className="p-5 max-md:p-[13px]">
        <NumeroHeroi
          rotulo={title}
          valor={value === null ? <Skeleton className="h-8 w-20" /> : value}
          nota={
            <>
              {typeof delta === 'number' && (
                <span className={cn('flex items-center gap-1', delta >= 0 ? 'text-[var(--sucesso)]' : 'text-destructive')}>
                  {delta >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                  {delta >= 0 ? '+' : ''}{pct(delta)} vs mesmo trecho anterior
                </span>
              )}
              {hint && <span className="block">{hint}</span>}
            </>
          }
        />
      </CardContent>
    </Card>
  );
}

function TemperatureBadge({ t }: { t: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    hot: { label: '🔥 Quente', cls: 'bg-destructive/10 text-destructive border-destructive/30' },
    warm: { label: 'Morno', cls: 'bg-[var(--aviso-suave)] text-[var(--aviso)] border-[var(--aviso-borda)]' },
    cold: { label: 'Frio', cls: 'bg-blue-500/10 text-blue-500 border-blue-500/20' },
  };
  const cfg = map[t] ?? { label: t, cls: '' };
  return <Badge variant="outline" className={cfg.cls}>{cfg.label}</Badge>;
}
