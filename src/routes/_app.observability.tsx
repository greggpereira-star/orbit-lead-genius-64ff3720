import { Link, createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Fingerprint,
  Key,
  LifeBuoy,
  Loader2,
  PlayCircle,
  RefreshCcw,
  Server,
  ShieldCheck,
  User,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/core/auth/hooks/useAuth';
import type { Json } from '@/integrations/supabase/types';
import { supabase } from '@/lib/supabase';
import { podeAdministrar } from '@/lib/whatsapp/papeis';
import { reprocessCvcrmDlqEntry } from '@/modules/cvcrm/services/dlq.functions';
import { nomeDaConexao, nomeDoEnvio, nomeDoNivel } from '@/modules/observability/lib/rotulos';

export const Route = createFileRoute('/_app/observability')({
  component: ObservabilityPage,
});

interface DlqEntry {
  id: string;
  company_id: string;
  lead_id: string;
  trace_id: string | null;
  delivery_log_id: string | null;
  failure_reason: string | null;
  payload: Json | null;
  last_error: string | null;
  retry_count: number | null;
  created_at: string | null;
  resolved_at: string | null;
}

interface DeliveryLog {
  id: string;
  lead_id: string;
  trace_id: string | null;
  status: string;
  attempt_count: number | null;
  status_code: number | null;
  error_message: string | null;
  cvcrm_lead_id: string | null;
  next_retry_at: string | null;
  sent_at: string | null;
  created_at: string | null;
}

interface SystemLog {
  id: string;
  level: string;
  message: string;
  component: string | null;
  trace_id: string | null;
  created_at: string | null;
}

interface ObservabilityData {
  dlq: DlqEntry[];
  deliveries: DeliveryLog[];
  systemLogs: SystemLog[];
  cvcrmStatus: string;
}

async function fetchObservabilityData(companyId: string): Promise<ObservabilityData> {
  const [dlqResult, deliveryResult, logsResult, cvcrmResult] = await Promise.all([
    supabase
      .from('cvcrm_dead_letter_queue')
      .select('id, company_id, lead_id, trace_id, delivery_log_id, failure_reason, payload, last_error, retry_count, created_at, resolved_at')
      .eq('company_id', companyId)
      .is('resolved_at', null)
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('cvcrm_delivery_logs')
      .select('id, lead_id, trace_id, status, attempt_count, status_code, error_message, cvcrm_lead_id, next_retry_at, sent_at, created_at')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('system_logs')
      .select('id, level, message, component, trace_id, created_at')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .limit(8),
    supabase
      .from('cvcrm_integrations')
      .select('connection_status')
      .eq('company_id', companyId)
      .maybeSingle(),
  ]);

  if (dlqResult.error) throw new Error(dlqResult.error.message);
  if (deliveryResult.error) throw new Error(deliveryResult.error.message);
  if (logsResult.error) throw new Error(logsResult.error.message);

  const cvcrmRecord = cvcrmResult.data as { connection_status?: string } | null;

  return {
    dlq: (dlqResult.data ?? []) as DlqEntry[],
    deliveries: (deliveryResult.data ?? []) as DeliveryLog[],
    systemLogs: (logsResult.data ?? []) as SystemLog[],
    cvcrmStatus: cvcrmRecord?.connection_status ?? 'disconnected',
  };
}

/**
 * Esconder do menu não basta: o endereço continua digitável. A conferência fica
 * antes de qualquer consulta, então quem não administra nem chega a buscar nada.
 */
function ObservabilityPage() {
  const { membership } = useAuth();

  if (!membership) {
    return (
      <p role="status" className="flex items-center gap-2 py-16 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Conferindo seu acesso…
      </p>
    );
  }

  if (!podeAdministrar(membership.role)) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
        <h1 className="text-xl font-bold text-foreground">Tela restrita</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          A saúde do sistema é visível apenas para dono e administrador da empresa.
        </p>
        <Button asChild className="mt-6 h-11">
          <Link to="/dashboard">Ir para o Dashboard</Link>
        </Button>
      </div>
    );
  }

  return <SaudeDoSistema />;
}

function SaudeDoSistema() {
  const auth = useAuth();
  const { company } = auth;
  const companyId = company?.id;
  const queryClient = useQueryClient();
  const reprocessDlq = useServerFn(reprocessCvcrmDlqEntry);
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState<string>('all');
  const [selectedDlqEntry, setSelectedDlqEntry] = useState<DlqEntry | null>(null);

  const observabilityQuery = useQuery({
    queryKey: ['observability', companyId],
    queryFn: () => fetchObservabilityData(companyId ?? ''),
    enabled: Boolean(companyId),
    refetchInterval: 30_000,
  });

  const reprocessMutation = useMutation({
    mutationFn: (entry: DlqEntry) => {
      if (!companyId) throw new Error('Workspace não carregado.');
      return reprocessDlq({ data: { dlqId: entry.id, companyId } });
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['observability'] });
      if (result.success) {
        toast.success(result.message);
        setSelectedDlqEntry(null);
      } else {
        toast.error(result.message);
      }
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : 'Não foi possível reenviar este item.');
    },
  });

  const data = observabilityQuery.data;
  const deliveries = data?.deliveries ?? [];
  const dlq = data?.dlq ?? [];
  const systemLogs = data?.systemLogs ?? [];
  const summary = buildDeliverySummary(deliveries, dlq.length, data?.cvcrmStatus ?? 'disconnected');
  // Sem dados, zero falhas não quer dizer "tudo normal": a tela não pode afirmar isso.
  const semDados = observabilityQuery.isError && !data;

  const filteredDeliveries = useMemo(() => {
    if (deliveryStatusFilter === 'all') return deliveries;
    return deliveries.filter((d) => d.status === deliveryStatusFilter);
  }, [deliveries, deliveryStatusFilter]);

  return (
    <div className="space-y-6">

      <div className="flex flex-wrap justify-between items-center gap-3">
        <div className="min-w-0">
          <h1 className="titulo-da-tela text-2xl sm:text-3xl font-bold tracking-tight text-foreground">Saúde do sistema</h1>
          <p className="text-muted-foreground text-sm font-medium">Envios ao CV.CRM, registros do sistema e dados desta sessão.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => observabilityQuery.refetch()} className="gap-2 font-bold">
            <RefreshCcw className="h-4 w-4" />
            Atualizar
          </Button>
        </div>
      </div>

      {observabilityQuery.error ? (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Não foi possível carregar estes dados</AlertTitle>
          <AlertDescription>{observabilityQuery.error.message}</AlertDescription>
        </Alert>
      ) : null}

      <Tabs defaultValue="system" className="w-full">
        <TabsList className="grid w-full max-w-2xl grid-cols-3">
          <TabsTrigger value="system">Visão geral</TabsTrigger>
          <TabsTrigger value="cvcrm">CV.CRM</TabsTrigger>
          <TabsTrigger value="auth">Sessão</TabsTrigger>
        </TabsList>

        <TabsContent value="system" className="space-y-6 pt-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {semDados ? null : summary.map((item) => <HealthCard key={item.label} item={item} isLoading={observabilityQuery.isLoading} />)}
          </div>

          {semDados ? null : <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="min-w-0 border-none shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Activity className="h-5 w-5 text-primary" />
                  Registros recentes do sistema
                </CardTitle>
              </CardHeader>
              <CardContent>
                <SystemLogTable logs={systemLogs} isLoading={observabilityQuery.isLoading} />
              </CardContent>
            </Card>

            <Card className="border-dashed bg-card shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 font-bold">
                  <AlertTriangle className="h-5 w-5 text-destructive" />
                  Fila de falhas
                </CardTitle>
                <CardDescription>Envios ao CV.CRM que falharam de vez e esperam análise.</CardDescription>
              </CardHeader>
              <CardContent>
                <DlqSummary dlq={dlq} isLoading={observabilityQuery.isLoading} />
              </CardContent>
            </Card>
          </div>}
        </TabsContent>

        <TabsContent value="cvcrm" className="space-y-6 pt-4">
          {semDados ? null : <>
          <Card className="border-none shadow-sm">
            <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Server className="h-5 w-5 text-primary" />
                  Envios ao CV.CRM
                </CardTitle>
                <CardDescription>Os 20 envios mais recentes: concluídos, com falha e à espera de nova tentativa.</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Select value={deliveryStatusFilter} onValueChange={setDeliveryStatusFilter}>
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="Filtrar situação" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas as situações</SelectItem>
                    {['success', 'sending', 'retrying', 'failed', 'dead_letter'].map((s) => (
                      <SelectItem key={s} value={s}>{nomeDoEnvio(s)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Badge variant={data?.cvcrmStatus === 'connected' ? 'default' : 'secondary'} className="uppercase">
                  {data ? nomeDaConexao(data.cvcrmStatus) : 'Carregando'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <DeliveryTable deliveries={filteredDeliveries} isLoading={observabilityQuery.isLoading} />
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-destructive" />
                Reenviar falhas
              </CardTitle>
              <CardDescription>Use depois de corrigir token, subdomínio ou campos obrigatórios, ou quando o CV.CRM voltar.</CardDescription>
            </CardHeader>
            <CardContent>
              <DlqTable
                dlq={dlq}
                isLoading={observabilityQuery.isLoading}
                processingId={reprocessMutation.variables?.id ?? null}
                onReprocess={(entry) => reprocessMutation.mutate(entry)}
                onViewDetails={(entry) => setSelectedDlqEntry(entry)}
              />
            </CardContent>
          </Card>
          </>}
        </TabsContent>


        <TabsContent value="auth" className="space-y-6 pt-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card className="min-w-0 md:col-span-2 border-none shadow-sm">
              <CardHeader className="bg-muted/30 border-b">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Fingerprint className="h-5 w-5 text-primary" />
                  Sessão atual
                </CardTitle>
                <CardDescription>O que o sistema sabe sobre o seu acesso neste momento.</CardDescription>
              </CardHeader>
              <CardContent className="pt-6 space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8">
                  <div className="min-w-0 space-y-4">
                    <div>
                      <label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">Estado</label>
                      <div className="mt-1">
                        <Badge className={`text-lg px-4 py-1 font-black ${
                          auth.state === 'READY' ? 'bg-[var(--sucesso)] text-white' : 
                          auth.state === 'ERROR' ? 'bg-destructive' : 'bg-primary animate-pulse'
                        }`}>
                          {auth.state}
                        </Badge>
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">ID de rastreio</label>
                      <div className="mt-1 font-mono text-sm font-bold text-primary bg-primary/5 p-2 rounded border border-primary/10 break-all">
                        {auth.traceId}
                      </div>
                    </div>
                  </div>

                  <div className="min-w-0 space-y-4">
                    <div>
                      <label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">Usuário</label>
                      <div className="mt-2 flex items-center gap-3">
                         <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                           <User className="h-5 w-5 text-primary" />
                         </div>
                          <div className="min-w-0">
                           <p className="text-sm font-bold leading-none">{auth.user?.name || 'Sem nome'}</p>
                            <p className="mt-1 truncate text-[11px] text-muted-foreground">{auth.user?.email || 'Sem e-mail'}</p>
                         </div>
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">Empresa</label>
                      <div className="mt-2 flex items-center gap-3">
                         <div className={`h-10 w-10 rounded-full flex items-center justify-center ${auth.company ? 'bg-[var(--sucesso-suave)] text-[var(--sucesso)]' : 'bg-destructive/10 text-destructive'}`}>
                           <ShieldCheck className="h-5 w-5" />
                         </div>
                         <div className="min-w-0">
                           <p className="text-sm font-bold leading-none">{auth.company?.name || 'Sem empresa'}</p>
                           <p className="text-[10px] font-mono text-muted-foreground mt-1 break-all">{auth.company?.id || 'Não identificada'}</p>
                         </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="max-h-60 overflow-auto rounded-lg border bg-muted p-4 font-mono text-[10px] text-muted-foreground">
                  <p className="mb-2 text-primary">// Dados da sessão</p>
                  <pre>{JSON.stringify({ 
                    state: auth.state, 
                    isAuthenticated: auth.isAuthenticated, 
                    isReady: auth.isReady, 
                    user: auth.user, 
                    company: auth.company 
                  }, null, 2)}</pre>
                </div>
              </CardContent>
            </Card>

            <div className="space-y-6">
              <Card className="border-none shadow-sm">
                <CardHeader>
                  <CardTitle className="text-sm font-bold uppercase tracking-wider">Ações da sessão</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Button variant="outline" className="w-full justify-start gap-3 h-11 font-bold" onClick={() => auth.refreshContext()}>
                    <RefreshCcw className="h-4 w-4 text-primary" />
                    Recarregar dados
                  </Button>
                  <Button variant="outline" className="w-full justify-start gap-3 h-11 font-bold" onClick={() => {
                    localStorage.clear();
                    sessionStorage.clear();
                    window.location.reload();
                  }}>
                    <Key className="h-4 w-4 text-[var(--aviso)]" />
                    Limpar este navegador
                  </Button>
                  <Button variant="destructive" className="w-full justify-start gap-3 h-11 font-bold" onClick={() => auth.logout()}>
                    <Zap className="h-4 w-4" />
                    Sair da conta
                  </Button>
                </CardContent>
              </Card>

                <Card className="border-primary/10 bg-primary/5 shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-black uppercase text-primary tracking-widest flex items-center gap-2">
                    <LifeBuoy className="h-3 w-3" />
                    Proteção de acesso
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-[11px] font-medium leading-relaxed text-muted-foreground">
                    As telas protegidas só abrem com o estado <b>READY</b>, para nunca aparecerem sem uma empresa definida.
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <DlqDetailsDialog
        entry={selectedDlqEntry}
        onOpenChange={(open) => !open && setSelectedDlqEntry(null)}
        onReprocess={(entry) => reprocessMutation.mutate(entry)}
        isProcessing={reprocessMutation.isPending}
      />
    </div>

  );
}

interface HealthSummaryItem {
  label: string;
  value: string;
  status: 'healthy' | 'degraded' | 'down';
}

function buildDeliverySummary(deliveries: DeliveryLog[], dlqCount: number, cvcrmStatus: string): HealthSummaryItem[] {
  const successCount = deliveries.filter((delivery) => delivery.status === 'success').length;
  const retryingCount = deliveries.filter((delivery) => delivery.status === 'retrying').length;
  const failedCount = deliveries.filter((delivery) => delivery.status === 'failed' || delivery.status === 'dead_letter').length;

  return [
    {
      label: 'Conexão CV.CRM',
      value: nomeDaConexao(cvcrmStatus),
      status: cvcrmStatus === 'connected' ? 'healthy' : 'degraded',
    },
    {
      label: 'Envios concluídos',
      value: `${successCount}/${deliveries.length}`,
      status: failedCount > successCount ? 'degraded' : 'healthy',
    },
    {
      label: 'Nova tentativa',
      value: String(retryingCount),
      status: retryingCount > 0 ? 'degraded' : 'healthy',
    },
    {
      label: 'Fila de falhas',
      value: String(dlqCount),
      status: dlqCount > 0 ? 'down' : 'healthy',
    },
  ];
}

const NOME_DA_SITUACAO: Record<HealthSummaryItem['status'], string> = {
  healthy: 'Normal',
  degraded: 'Atenção',
  down: 'Falha',
};

function HealthCard({ item, isLoading }: { item: HealthSummaryItem; isLoading: boolean }) {
  if (isLoading) return <Skeleton className="h-24" />;

  return (
    <Card className="border-none shadow-sm">
      <CardContent className="flex items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <div className={item.status === 'down' ? 'text-destructive' : item.status === 'degraded' ? 'text-muted-foreground' : 'text-primary'}>
            <Server className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">{item.label}</p>
            <p className="text-sm font-bold">{item.value}</p>
          </div>
        </div>
        <Badge variant={item.status === 'down' ? 'destructive' : item.status === 'degraded' ? 'secondary' : 'default'} className="shrink-0 font-bold">
          {NOME_DA_SITUACAO[item.status]}
        </Badge>
      </CardContent>
    </Card>
  );
}

function SystemLogTable({ logs, isLoading }: { logs: SystemLog[]; isLoading: boolean }) {
  if (isLoading) return <Skeleton className="h-56" />;

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Nível</TableHead>
          <TableHead>Mensagem</TableHead>
          <TableHead>Quando</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {logs.length === 0 ? (
          <EmptyRow colSpan={3} message="Nenhum registro recente nesta empresa." />
        ) : (
          logs.map((log) => (
            <TableRow key={log.id}>
              <TableCell><Badge variant={log.level === 'error' ? 'destructive' : 'secondary'}>{nomeDoNivel(log.level)}</Badge></TableCell>
              <TableCell className="max-w-[360px] truncate text-xs font-medium">{log.component ? `${log.component}: ` : ''}{log.message}</TableCell>
              <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(log.created_at)}</TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

function DlqSummary({ dlq, isLoading }: { dlq: DlqEntry[]; isLoading: boolean }) {
  if (isLoading) return <Skeleton className="h-32" />;
  if (dlq.length === 0) {
    return (
      <div className="py-8 text-center">
        <CheckCircle2 className="mx-auto mb-2 h-12 w-12 text-primary" />
        <p className="text-sm font-bold">Nenhuma falha pendente</p>
        <p className="mt-1 text-xs text-muted-foreground">A fila de falhas está vazia.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-3xl font-black text-destructive">{dlq.length}</p>
      <p className="text-sm font-medium text-muted-foreground">{dlq.length === 1 ? 'envio espera' : 'envios esperam'} reenvio manual.</p>
      <Alert variant="destructive">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>Intervenção necessária</AlertTitle>
        <AlertDescription>Corrija a causa antes de reenviar, para o envio não falhar de novo.</AlertDescription>
      </Alert>
    </div>
  );
}

function DeliveryTable({ deliveries, isLoading }: { deliveries: DeliveryLog[]; isLoading: boolean }) {
  if (isLoading) return <Skeleton className="h-72" />;

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Situação</TableHead>
          <TableHead>Lead</TableHead>
          <TableHead>Tentativas</TableHead>
          <TableHead>HTTP</TableHead>
          <TableHead>Próxima tentativa</TableHead>
          <TableHead>Rastreio</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {deliveries.length === 0 ? (
          <EmptyRow colSpan={6} message="Nenhum envio ao CV.CRM registrado ainda." />
        ) : (
          deliveries.map((delivery) => (
            <TableRow key={delivery.id}>
              <TableCell><StatusBadge status={delivery.status} /></TableCell>
              <TableCell className="font-mono text-xs">{shortId(delivery.lead_id)}</TableCell>
              <TableCell className="text-xs font-bold">{delivery.attempt_count ?? 0}</TableCell>
              <TableCell className="text-xs">{delivery.status_code ?? '—'}</TableCell>
              <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(delivery.next_retry_at)}</TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">{shortId(delivery.trace_id)}</TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

function DlqTable({
  dlq,
  isLoading,
  processingId,
  onReprocess,
  onViewDetails,
}: {
  dlq: DlqEntry[];
  isLoading: boolean;
  processingId: string | null;
  onReprocess: (entry: DlqEntry) => void;
  onViewDetails: (entry: DlqEntry) => void;
}) {
  if (isLoading) return <Skeleton className="h-80" />;

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Criado em</TableHead>
          <TableHead>Lead</TableHead>
          <TableHead>Motivo</TableHead>
          <TableHead>Tentativas</TableHead>
          <TableHead>Rastreio</TableHead>
          <TableHead className="text-right">Ações</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {dlq.length === 0 ? (
          <EmptyRow colSpan={6} message="Nenhuma falha pendente." />
        ) : (
          dlq.map((entry) => (
            <TableRow key={entry.id}>
              <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(entry.created_at)}</TableCell>
              <TableCell className="font-mono text-xs">{shortId(entry.lead_id)}</TableCell>
              <TableCell className="max-w-[360px] truncate text-xs" title={entry.last_error ?? entry.failure_reason ?? undefined}>
                {entry.failure_reason ?? entry.last_error ?? 'Falha sem mensagem registrada'}
              </TableCell>
              <TableCell className="text-xs font-bold">{entry.retry_count ?? 0}</TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">{shortId(entry.trace_id)}</TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" className="gap-2" onClick={() => onViewDetails(entry)}>
                    <Eye className="h-4 w-4" />
                    Detalhes
                  </Button>
                  <Button size="sm" variant="outline" className="gap-2" disabled={Boolean(processingId)} onClick={() => onReprocess(entry)}>
                    {processingId === entry.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-4 w-4" />}
                    Reenviar
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

function DlqDetailsDialog({
  entry,
  onOpenChange,
  onReprocess,
  isProcessing,
}: {
  entry: DlqEntry | null;
  onOpenChange: (open: boolean) => void;
  onReprocess: (entry: DlqEntry) => void;
  isProcessing: boolean;
}) {
  return (
    <Dialog open={Boolean(entry)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            Detalhes da falha no CV.CRM
          </DialogTitle>
          <DialogDescription>
            Dados enviados e a mensagem de erro devolvida pelo CV.CRM.
          </DialogDescription>
        </DialogHeader>

        {entry ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-xs">
              <DetailField label="ID do lead" value={entry.lead_id} mono />
              <DetailField label="ID de rastreio" value={entry.trace_id ?? '—'} mono />
              <DetailField label="Tentativas" value={String(entry.retry_count ?? 0)} />
              <DetailField label="Criado em" value={formatDateTime(entry.created_at)} />
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Motivo da falha</p>
              <div className="rounded-md border bg-destructive/5 p-3 text-sm">
                {entry.failure_reason ?? 'Não informado'}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Erro detalhado</p>
              <ScrollArea className="h-32 rounded-md border bg-muted p-3">
                <pre className="text-[11px] font-mono whitespace-pre-wrap break-all">
                  {entry.last_error ?? 'Sem detalhes adicionais.'}
                </pre>
              </ScrollArea>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Dados enviados</p>
              <ScrollArea className="h-64 rounded-md border bg-muted p-3">
                <pre className="text-[11px] font-mono whitespace-pre-wrap break-all">
                  {entry.payload ? JSON.stringify(entry.payload, null, 2) : 'Dados indisponíveis.'}
                </pre>
              </ScrollArea>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => onOpenChange(false)}>Fechar</Button>
              <Button
                className="gap-2"
                disabled={isProcessing}
                onClick={() => onReprocess(entry)}
              >
                {isProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-4 w-4" />}
                Reenviar agora
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function DetailField({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className={`mt-1 break-all ${mono ? 'font-mono' : ''}`}>{value}</p>
    </div>
  );
}


function StatusBadge({ status }: { status: string }) {
  const variant = status === 'success' ? 'default' : status === 'retrying' || status === 'sending' ? 'secondary' : 'destructive';
  return <Badge variant={variant} className="whitespace-nowrap">{nomeDoEnvio(status)}</Badge>;
}

function EmptyRow({ colSpan, message }: { colSpan: number; message: string }) {
  return (
    <TableRow>
      <TableCell colSpan={colSpan} className="py-8 text-center text-xs italic text-muted-foreground">
        {message}
      </TableCell>
    </TableRow>
  );
}

function formatDateTime(value: string | null): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function shortId(value: string | null): string {
  if (!value) return '—';
  return value.length > 12 ? `${value.slice(0, 8)}…` : value;
}
