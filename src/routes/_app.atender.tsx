import { useMemo, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Clock, ListChecks, MessageCircle, PhoneCall, RefreshCw, UserPlus, UserX } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/core/auth/hooks/useAuth';
import { useSomenteLeitura } from '@/modules/permissoes/usePermissoes';
import { formatarDuracao } from '@/modules/analytics/lib/resposta';
import { cn } from '@/lib/utils';
import { AcoesEmLote } from '@/modules/crm/components/AcoesEmLote';
import { LeadDetailDialog } from '@/modules/crm/components/LeadDetailDialog';
import { carregarFila } from '@/modules/crm/services/filaService';
import { registrarContato } from '@/modules/crm/services/contatoService';
import { atribuirResponsavel, type LeadRow } from '@/modules/crm/services/leadService';
import { listarMembrosDaEquipe } from '@/modules/crm/services/teamService';
import { CANAIS_DE_CONTATO, type CanalDeContato } from '@/modules/crm/lib/contatos';
import { filtrarPorDono, montarFila, type ItemDaFila, type Motivo, type OrdemSemContato } from '@/modules/crm/lib/filaDeAtendimento';
import { getLeadOrigin, whatsappLink } from '@/modules/crm/lib/leadFields';

export const Route = createFileRoute('/_app/atender')({ component: AtenderPage });

const POR_VEZ = 50;
/* No máximo este tanto num lote: mover é um pedido por lead, e a pessoa precisa conseguir conferir. */
const TETO_DO_LOTE = 1000;

const MOTIVOS: { valor: Motivo; rotulo: string; Icone: typeof Clock }[] = [
  { valor: 'esperando', rotulo: 'Esperando resposta', Icone: Clock },
  { valor: 'tarefa', rotulo: 'Tarefas vencidas', Icone: ListChecks },
  { valor: 'sem_contato', rotulo: 'Sem contato', Icone: UserX },
];

const frase = (i: ItemDaFila<LeadRow>, agora: number) => {
  const ha = formatarDuracao(Math.max(0, (agora - Date.parse(i.desde)) / 1000));
  if (i.motivo === 'esperando') return `Esperando resposta há ${ha}`;
  if (i.motivo === 'tarefa') return `Tarefa vencida há ${ha}: ${i.tarefa}`;
  return `Chegou há ${ha} e não tem contato registrado`;
};

function AtenderPage() {
  const { company, user } = useAuth();
  const companyId = company?.id;
  const leitura = useSomenteLeitura();
  const qc = useQueryClient();
  const [motivo, setMotivo] = useState<Motivo | 'todos'>('todos');
  const [dono, setDono] = useState<'todos' | 'meus' | 'sem'>('todos');
  const [ordem, setOrdem] = useState<OrdemSemContato>('recentes');
  const [mostrando, setMostrando] = useState(POR_VEZ);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [aberto, setAberto] = useState<LeadRow | null>(null);

  const dados = useQuery({
    queryKey: ['fila', companyId],
    enabled: Boolean(companyId),
    queryFn: () => carregarFila(companyId as string),
    refetchInterval: 60_000,
  });
  const equipe = useQuery({
    queryKey: ['equipe', companyId],
    enabled: Boolean(companyId),
    queryFn: () => listarMembrosDaEquipe(companyId as string),
  });
  const nomes = useMemo(() => new Map((equipe.data ?? []).map((m) => [m.userId, m.nome])), [equipe.data]);

  // O relógio anda junto com a lista: "há 3 h" e a ordem saem do mesmo instante.
  const agora = useMemo(() => Date.now(), [dados.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const fila = useMemo(() => (dados.data ? montarFila(dados.data, agora, ordem) : []), [dados.data, agora, ordem]);
  const doDono = filtrarPorDono(fila, dono, user?.id ?? null);
  const lista = motivo === 'todos' ? doDono : doDono.filter((i) => i.motivo === motivo);
  const visiveis = lista.slice(0, mostrando);
  // Só conta o que está na lista filtrada: marcado que saiu do filtro não é alterado por engano.
  const selecionados = lista.filter((i) => marcados.includes(i.lead.id)).map((i) => i.lead);

  const atualizar = () => {
    for (const chave of ['fila', 'leads', 'lead-contacts', 'tempo-de-resposta']) void qc.invalidateQueries({ queryKey: [chave] });
  };
  const registrar = useMutation({
    mutationFn: (v: { leadId: string; canal: CanalDeContato }) => registrarContato(v.leadId, v.canal),
    onSuccess: () => { toast.success('Contato registrado'); atualizar(); },
    onError: (e: Error) => toast.error('Não deu para registrar o contato', { description: e.message }),
  });
  const assumir = useMutation({
    mutationFn: (leadId: string) => atribuirResponsavel(leadId, user!.id),
    onSuccess: () => { toast.success('Lead com você'); atualizar(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const mudarFiltro = (f: () => void) => { f(); setMostrando(POR_VEZ); setMarcados([]); };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-[13px]">
      <div className="flex items-start justify-between gap-[13px]">
        <div className="min-w-0">
          <h1 className="titulo-da-tela text-2xl font-bold tracking-tight">Atender agora</h1>
          <p className="text-sm text-muted-foreground">Quem espera resposta vem primeiro, depois tarefas vencidas e quem ainda não teve contato.</p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Atualizar a fila" onClick={() => void dados.refetch()} disabled={dados.isFetching}>
          <RefreshCw className={cn('h-4 w-4', dados.isFetching && 'animate-spin')} />
        </Button>
      </div>

      <div role="group" aria-label="Filtrar por motivo" className="grid grid-cols-3 gap-2">
        {MOTIVOS.map(({ valor, rotulo, Icone }) => {
          const n = doDono.filter((i) => i.motivo === valor).length;
          const ativo = motivo === valor;
          return (
            <button
              key={valor}
              type="button"
              aria-pressed={ativo}
              onClick={() => mudarFiltro(() => setMotivo(ativo ? 'todos' : valor))}
              className={cn('cartao flex min-h-[89px] min-w-0 flex-col items-start justify-center gap-1 px-[13px] py-2 text-left', ativo && 'ring-2 ring-inset ring-[var(--selecao-anel)]')}
            >
              <span className={cn('text-[26px] font-semibold leading-none tabular-nums', n === 0 ? 'text-muted-foreground' : valor !== 'sem_contato' && 'text-[var(--aviso)]')}>
                {dados.data ? n : '–'}
              </span>
              <span className="flex items-start gap-1 text-[11px] leading-[13px] text-muted-foreground sm:text-[13px] sm:leading-[17px]">
                <Icone className="mt-px hidden h-3.5 w-3.5 shrink-0 sm:block" /> {rotulo}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        <Segmento
          rotulo="De quem"
          valor={dono}
          opcoes={[['todos', 'Todos'], ['meus', 'Meus'], ['sem', 'Sem responsável']]}
          aoMudar={(v) => mudarFiltro(() => setDono(v))}
        />
        {(motivo === 'todos' || motivo === 'sem_contato') && (
          <Segmento
            rotulo="Ordem de quem está sem contato"
            valor={ordem}
            opcoes={[['recentes', 'Mais recentes'], ['antigos', 'Mais antigos']]}
            aoMudar={(v) => mudarFiltro(() => setOrdem(v))}
          />
        )}
      </div>

      {!leitura && lista.length > 0 && (
        <div className={cn('flex flex-wrap items-center gap-2 rounded-[13px] border bg-card px-[13px] py-2', selecionados.length > 0 && 'sticky top-0 z-20 border-[var(--selecao-borda)] shadow-md')}>
          <label className="flex min-h-11 flex-1 items-center gap-[13px] text-sm font-medium">
            <Checkbox
              checked={selecionados.length > 0 && visiveis.every((i) => marcados.includes(i.lead.id))}
              onCheckedChange={(v) => setMarcados(v ? visiveis.map((i) => i.lead.id) : [])}
              aria-label="Selecionar os leads à vista"
            />
            {selecionados.length === 0 ? 'Selecionar' : selecionados.length === 1 ? '1 selecionado' : `${selecionados.length} selecionados`}
          </label>
          {selecionados.length > 0 && selecionados.length < lista.length && lista.length <= TETO_DO_LOTE && (
            <Button variant="ghost" size="sm" className="text-primary" onClick={() => setMarcados(lista.map((i) => i.lead.id))}>
              Selecionar todos os {lista.length}
            </Button>
          )}
          {selecionados.length > 0 && companyId && (
            <AcoesEmLote companyId={companyId} selecionados={selecionados} aoConcluir={(falhas) => setMarcados(falhas)} />
          )}
        </div>
      )}

      {dados.isPending ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full" />)}</div>
      ) : dados.isError && !dados.data ? (
        <div role="alert" className="cartao space-y-2 p-[21px] text-center">
          <p className="font-medium">Não deu para montar a fila.</p>
          <p className="text-sm text-muted-foreground">{(dados.error as Error).message}</p>
          <Button variant="outline" onClick={() => void dados.refetch()}>Tentar de novo</Button>
        </div>
      ) : lista.length === 0 ? (
        <p className="cartao p-[34px] text-center text-sm text-muted-foreground">
          {fila.length === 0 ? 'Ninguém esperando agora.' : 'Ninguém neste filtro.'}
        </p>
      ) : (
        <ul className="cartao divide-y overflow-hidden p-0">
          {visiveis.map((i) => {
            const nome = i.lead.name || 'Lead sem nome';
            const url = whatsappLink(i.lead.phone);
            const responsavel = i.lead.assigned_to ? nomes.get(i.lead.assigned_to) ?? 'Com responsável' : null;
            return (
              <li key={i.lead.id} className={cn('flex items-start gap-[13px] p-[13px]', marcados.includes(i.lead.id) && 'bg-[var(--selecao-suave)]')}>
                {!leitura && (
                  <Checkbox
                    className="mt-1"
                    aria-label={`Selecionar ${nome}`}
                    checked={marcados.includes(i.lead.id)}
                    onCheckedChange={() => setMarcados((m) => (m.includes(i.lead.id) ? m.filter((x) => x !== i.lead.id) : [...m, i.lead.id]))}
                  />
                )}
                <div className="min-w-0 flex-1 space-y-2">
                  <button type="button" className="block w-full text-left" onClick={() => setAberto(i.lead)}>
                    <span className="block truncate text-sm font-semibold">{nome}</span>
                    <span className={cn('line-clamp-2 text-[13px] leading-[17px]', i.motivo === 'sem_contato' ? 'text-muted-foreground' : 'font-medium text-[var(--aviso)]')}>
                      {frase(i, agora)}
                    </span>
                    <span className="block truncate text-[11px] leading-[17px] text-muted-foreground">
                      {[getLeadOrigin(i.lead), responsavel ?? 'sem responsável'].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                  <div className="flex flex-wrap gap-2">
                    {i.conversaId ? (
                      <Button asChild size="sm" className="gap-2">
                        <Link to="/whatsapp" search={{ conversa: i.conversaId }}><MessageCircle className="h-4 w-4" /> Abrir conversa</Link>
                      </Button>
                    ) : url ? (
                      <Button asChild size="sm" className="gap-2">
                        <a href={url} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" /> WhatsApp</a>
                      </Button>
                    ) : null}
                    {!leitura && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="sm" variant="outline" className="gap-2" disabled={registrar.isPending}>
                            <PhoneCall className="h-4 w-4" /> Registrar contato
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-52">
                          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Falei agora por…</DropdownMenuLabel>
                          {CANAIS_DE_CONTATO.map((c) => (
                            <DropdownMenuItem key={c.valor} className="min-h-11 md:min-h-0" onSelect={() => registrar.mutate({ leadId: i.lead.id, canal: c.valor })}>
                              {c.rotulo}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                    {!leitura && !i.lead.assigned_to && user?.id && (
                      <Button size="sm" variant="ghost" className="gap-2" disabled={assumir.isPending} onClick={() => assumir.mutate(i.lead.id)}>
                        <UserPlus className="h-4 w-4" /> Assumir
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {lista.length > visiveis.length && (
        <Button variant="outline" className="w-full" onClick={() => setMostrando((n) => n + POR_VEZ)}>
          Mostrar mais ({lista.length - visiveis.length} na fila)
        </Button>
      )}

      <LeadDetailDialog
        lead={aberto}
        open={aberto !== null}
        onOpenChange={(o) => { if (!o) { setAberto(null); atualizar(); } }}
        originLabel="Origem"
        onStatusChange={atualizar}
        onLeadUpdated={(l) => setAberto((a) => (a && a.id === l.id ? l : a))}
      />
    </div>
  );
}

function Segmento<T extends string>({ rotulo, valor, opcoes, aoMudar }: { rotulo: string; valor: T; opcoes: [T, string][]; aoMudar: (v: T) => void }) {
  return (
    <div role="group" aria-label={rotulo} className="flex max-w-full gap-1 overflow-x-auto rounded-[13px] bg-muted p-1 max-sm:w-full">
      {opcoes.map(([v, nome]) => (
        <button
          key={v}
          type="button"
          aria-pressed={valor === v}
          onClick={() => aoMudar(v)}
          className={cn('h-11 whitespace-nowrap rounded-[10px] px-[13px] text-[13px] font-medium max-sm:flex-1 md:h-8', valor === v ? 'bg-card font-semibold text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
        >
          {nome}
        </button>
      ))}
    </div>
  );
}
