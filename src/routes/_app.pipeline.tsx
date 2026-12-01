/**
 * Pipeline de vendas.
 *
 * A página anterior estava em inglês ("Sales Pipeline", "New Deal") e tinha
 * dois controles sem função: o botão "New Deal" não fazia nada e as abas
 * Kanban/List não trocavam de visão. Foram removidos em vez de mantidos
 * inertes — um controle que não responde ensina o usuário a desconfiar da tela.
 */
import { useMemo, useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { CheckSquare, Search, SlidersHorizontal } from 'lucide-react';

import { useAuth } from '@/core/auth/hooks/useAuth';
import { KanbanBoard } from '@/modules/crm/components/KanbanBoard';
import { StageManagerDialog } from '@/modules/crm/components/StageManagerDialog';
import { usePodeExcluirLeads, usePodeGerenciar, useSomenteLeitura } from '@/modules/permissoes/usePermissoes';
import { ErrorBoundary } from '@/components/error/ErrorBoundary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getLeadOrigin } from '@/modules/crm/lib/leadFields';
import { listLeads } from '@/modules/crm/services/leadService';

export const Route = createFileRoute('/_app/pipeline')({
  component: PipelinePage,
});

function PipelinePage() {
  const { company } = useAuth();
  const companyId = company?.id ?? '';
  const [search, setSearch] = useState('');
  const [managing, setManaging] = useState(false);
  const podeEtapas = usePodeGerenciar('etapas');
  const leitura = useSomenteLeitura();
  const podeExcluirLeads = usePodeExcluirLeads();
  const [selecting, setSelecting] = useState(false);
  const [origin, setOrigin] = useState('');

  // Mesma chave do board: o React Query serve as duas do mesmo cache, então o
  // contador não custa uma requisição a mais.
  const leadsQuery = useQuery({
    queryKey: ['leads', companyId, 'board'],
    queryFn: () => listLeads(companyId),
    enabled: Boolean(companyId),
  });
  const total = leadsQuery.data?.length ?? 0;

  // As origens saem dos leads que já estão em memória. Uma lista fixa de
  // empreendimentos exigiria cadastro e sairia do ar no dia em que o cliente
  // subisse uma campanha nova sem avisar ninguém.
  const origens = useMemo(() => {
    const vistas = new Set<string>();
    for (const l of leadsQuery.data ?? []) {
      const o = getLeadOrigin(l);
      if (o) vistas.add(o);
    }
    return [...vistas].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [leadsQuery.data]);

  return (
    /* `flex-1 min-h-0` em vez de descontar altura na mão: o shell agora prende
       a altura da janela, então esta página só precisa ocupar o que sobrou.
       A versão anterior calculava `100dvh` menos o padding do <main> e
       esquecia o Topbar — o documento ficava mais alto que a janela pela
       altura dele, e aparecia uma segunda barra de rolagem. */
    <div data-largura-total className="flex min-h-0 flex-1 flex-col gap-5 overflow-hidden">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="titulo-da-tela text-2xl font-bold tracking-tight">Pipeline</h1>
          <p className="text-sm text-muted-foreground">
            {selecting
              ? 'Clique nos cards para mover, trocar o responsável ou excluir.'
              : total > 0
                ? `${total} ${total === 1 ? 'lead' : 'leads'} no funil.${leitura ? '' : ' Arraste para mudar de etapa.'}`
                : 'Arraste os leads entre as etapas do seu funil.'}
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {/* Só aparece quando há mais de uma origem: com uma só, o seletor
              seria um controle que não muda nada. */}
          {origens.length > 1 && (
            <Select value={origin || '__todos__'} onValueChange={(v) => setOrigin(v === '__todos__' ? '' : v)}>
              <SelectTrigger className="h-11 w-full sm:h-9 sm:w-52" aria-label="Filtrar por empreendimento">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__todos__">Todos os empreendimentos</SelectItem>
                {origens.map((o) => (
                  <SelectItem key={o} value={o}>{o}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <div className="relative w-full sm:w-auto">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar no funil…"
              aria-label="Buscar lead no funil"
              className="h-11 w-full pl-9 sm:h-9 sm:w-56"
            />
          </div>
          {podeExcluirLeads && (
            <Button
              variant={selecting ? 'secondary' : 'outline'}
              className="h-11 sm:h-9"
              aria-pressed={selecting}
              onClick={() => setSelecting((v) => !v)}
            >
              <CheckSquare className="mr-2 h-4 w-4" />
              {selecting ? 'Sair da seleção' : 'Selecionar'}
            </Button>
          )}
          {podeEtapas && (
            <Button variant="outline" className="h-11 sm:h-9" onClick={() => setManaging(true)}>
              <SlidersHorizontal className="mr-2 h-4 w-4" />
              Gerenciar etapas
            </Button>
          )}
        </div>
      </header>

      <div className="min-h-0 flex-1">
        <ErrorBoundary name="KanbanBoard">
          <KanbanBoard
            search={search}
            origin={origin}
            originLabel="Empreendimento"
            selecting={selecting}
            onExitSelection={() => setSelecting(false)}
          />
        </ErrorBoundary>
      </div>

      <StageManagerDialog companyId={companyId} open={managing} onOpenChange={setManaging} />
    </div>
  );
}
