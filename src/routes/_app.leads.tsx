import { createFileRoute, Link, useNavigate, useParams } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { celulaCsv } from '@/lib/csvSeguro';
import { ChevronLeft, ChevronRight, Columns3, Download, Loader2, Plus, PhoneForwarded, Trash2, UserPlus } from 'lucide-react';

import { LeadDetailDialog } from '@/modules/crm/components/LeadDetailDialog';
import { getLeadOrigin, toTitleCase } from '@/modules/crm/lib/leadFields';
import {
  agruparPorChegada, chaveDoCanal, contarCom, diasNaEtapa, distribuir, filtrarLeads, rotuloDoCanalDeOrigem,
  SEM_FILTRO, temperaturaGravada, type FiltrosDaLista,
} from '@/modules/crm/lib/listaDeLeads';
import { listStages } from '@/modules/crm/services/stageService';
import { listarMembrosDaEquipe } from '@/modules/crm/services/teamService';
import { ResumoDeLeads, type Foco } from '@/modules/crm/components/lista/ResumoDeLeads';
import { AcoesEmLote } from '@/modules/crm/components/AcoesEmLote';
import { NavegacaoDeLeads, type FiltroDaBarra, type FiltroLigado } from '@/modules/crm/components/lista/NavegacaoDeLeads';
import { CartoesDeLeads, TabelaDeLeads } from '@/modules/crm/components/lista/TabelaDeLeads';

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/core/auth/hooks/useAuth';
import { usePodeExcluirLeads, usePodeExportar, useSomenteLeitura } from '@/modules/permissoes/usePermissoes';
import {
  createLead,
  LeadDuplicadoError,
  deleteLead,
  deleteLeads,
  getLeadDisplayName,
  getLeadScore,
  getLeadTemperature,
  getLeadCompanyName,
  getLead,
  listLeads,
  type LeadRow,
} from '@/modules/crm/services/leadService';


/** Mover é um pedido por lead: acima disso, a pessoa não consegue conferir o que está fazendo. */
const TETO_DO_LOTE = 1000;
const TETO_DE_EXCLUSAO = 100;

export const Route = createFileRoute('/_app/leads')({
  component: LeadsPage,
});

interface LeadFormState {
  name: string;
  email: string;
  phone: string;
  companyName: string;
  source: string;
}

const INITIAL_FORM: LeadFormState = {
  name: '',
  email: '',
  phone: '',
  companyName: '',
  source: 'manual',
};

const ROTULO_DE_TEMPERATURA = { hot: 'Quente', warm: 'Morno', cold: 'Frio' } as const;

/**
 * Colunas da tabela.
 *
 * A coluna "origem" mostra o nome do formulário (numa imobiliária é o
 * empreendimento, numa clínica o procedimento) e, embaixo, o canal. Por isso o
 * rótulo é configurável: o dado generaliza, a palavra não.
 */
interface ColumnDef {
  id: string;
  label: string;
  defaultVisible: boolean;
  /** Colunas essenciais não entram no seletor: sem elas a linha perde sentido. */
  locked?: boolean;
}

const COLUMNS: ColumnDef[] = [
  { id: 'contato', label: 'Contato', defaultVisible: true, locked: true },
  { id: 'origem', label: 'Origem', defaultVisible: true },
  { id: 'cidade', label: 'Cidade', defaultVisible: true },
  { id: 'status', label: 'Etapa', defaultVisible: true },
  { id: 'atribuido', label: 'Responsável', defaultVisible: false },
  { id: 'criado', label: 'Chegada', defaultVisible: true },
];

/** Os filtros ficam guardados na aba: voltar da página do lead não zera o que se estava olhando. */
const FILTROS_STORAGE_KEY = 'altflow:leads:filtros';

function carregarFiltros(): { filtros: FiltrosDaLista; busca: string } {
  const limpo = { filtros: SEM_FILTRO, busca: '' };
  if (typeof window === 'undefined') return limpo;
  try {
    const salvo = JSON.parse(window.sessionStorage.getItem(FILTROS_STORAGE_KEY) ?? 'null');
    return salvo ? { filtros: { ...SEM_FILTRO, ...salvo.filtros }, busca: String(salvo.busca ?? '') } : limpo;
  } catch {
    return limpo;
  }
}

const COLS_STORAGE_KEY = 'altflow:leads:columns';

function loadVisibleColumns(): string[] {
  const fallback = COLUMNS.filter((c) => c.defaultVisible).map((c) => c.id);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(COLS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback;
    // Mantém só ids que ainda existem, senão uma coluna removida do código
    // deixaria a preferência salva quebrada.
    const valid = parsed.filter((id) => COLUMNS.some((c) => c.id === id));
    return valid.length ? valid : fallback;
  } catch {
    return fallback;
  }
}

function LeadsPage() {
  const { company, user } = useAuth();
  const podeExcluir = usePodeExcluirLeads();
  const leitura = useSomenteLeitura();
  const podeExportarDados = usePodeExportar();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [inicial] = useState(carregarFiltros);
  const [search, setSearch] = useState(inicial.busca);
  const [buscaAplicada, setBuscaAplicada] = useState(inicial.busca);
  const [filtros, setFiltros] = useState<FiltrosDaLista>(inicial.filtros);
  const mudar = (m: Partial<FiltrosDaLista>) => setFiltros((f) => ({ ...f, ...m }));
  /** Clicar de novo no que já está ligado desliga. */
  const alternar = <K extends keyof FiltrosDaLista>(k: K, v: FiltrosDaLista[K]) =>
    setFiltros((f) => ({ ...f, [k]: f[k] === v ? 'all' : v }));

  // Espera a digitação parar: cada busca vai ao banco.
  useEffect(() => {
    const t = window.setTimeout(() => setBuscaAplicada(search), 250);
    return () => window.clearTimeout(t);
  }, [search]);
  useEffect(() => {
    try {
      window.sessionStorage.setItem(FILTROS_STORAGE_KEY, JSON.stringify({ filtros, busca: search }));
    } catch {
      // Lembrar o filtro é conforto; storage bloqueado não pode derrubar a lista.
    }
  }, [filtros, search]);

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [form, setForm] = useState<LeadFormState>(INITIAL_FORM);
  const [detailLead, setDetailLead] = useState<LeadRow | null>(null);
  const [leadToDelete, setLeadToDelete] = useState<LeadRow | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [visibleCols, setVisibleCols] = useState<string[]>(loadVisibleColumns);

  // Rótulo da coluna de origem por nicho. Fica no localStorage por enquanto;
  // quando virar configuração de empresa, é só trocar a fonte aqui.
  const originLabel =
    (typeof window !== 'undefined' && window.localStorage.getItem('altflow:leads:originLabel')) || 'Origem';

  const toggleColumn = (id: string) => {
    setVisibleCols((prev) => {
      const next = prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id];
      try {
        window.localStorage.setItem(COLS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Preferência de coluna não vale quebrar a tela por causa de storage cheio.
      }
      return next;
    });
  };

  const companyId = company?.id;
  const currentUserId = user?.id ?? null;
  /* Uma consulta só (a busca vai ao banco); etapa, período, responsável, canal e
     origem filtram aqui, para os contadores de cada aba baterem com a lista. */
  const leadsQuery = useQuery({
    queryKey: ['leads', companyId, buscaAplicada],
    queryFn: () => listLeads(companyId ?? '', { search: buscaAplicada }),
    enabled: Boolean(companyId),
    placeholderData: keepPreviousData,
  });

  // Nome e cor da etapa vêm do funil da empresa, iguais aos do pipeline.
  const stagesQuery = useQuery({
    queryKey: ['stages', companyId],
    queryFn: () => listStages(companyId ?? ''),
    enabled: Boolean(companyId),
  });
  const stages = stagesQuery.data ?? [];

  const equipeQuery = useQuery({
    queryKey: ['equipe', companyId],
    queryFn: () => listarMembrosDaEquipe(companyId ?? ''),
    enabled: Boolean(companyId),
    staleTime: 5 * 60_000,
  });
  const equipe = equipeQuery.data ?? [];
  const nomeDe = (id: string) =>
    id === currentUserId ? 'Você' : equipe.find((m) => m.userId === id)?.nome ?? 'Fora da equipe';

  const createMutation = useMutation({
    mutationFn: () => {
      if (!companyId) throw new Error('Workspace não carregado.');
      return createLead({
        companyId,
        name: form.name,
        email: form.email,
        phone: form.phone,
        companyName: form.companyName,
        source: form.source,
      });
    },
    onSuccess: async (lead) => {
      await queryClient.invalidateQueries({ queryKey: ['leads'] });
      setForm(INITIAL_FORM);
      setIsDialogOpen(false);
      toast.success('Lead criado com histórico e score inicial.');
      navigate({ to: '/leads/$id', params: { id: lead.id } });
    },
    onError: (error) => {
      /* Duplicata não é erro de sistema, é um desencontro de informação: o
         contato já está no CRM. Dizer só "já existe" obrigaria a pessoa a
         procurar o lead à mão — por isso o aviso leva até ele. */
      if (error instanceof LeadDuplicadoError) {
        const { id, name } = error.leadExistente;
        toast.warning(`Este contato já é um lead: ${name?.trim() || "sem nome"}.`, {
          action: {
            label: "Abrir o existente",
            onClick: () => navigate({ to: "/leads/$id", params: { id } }),
          },
        });
        return;
      }
      toast.error(error instanceof Error ? error.message : 'Não foi possível criar o lead.');
    },
  });

  /* Exclusão definitiva: leva junto anotações, anexos, etiquetas e histórico,
     por cascata no banco. Por isso passa por confirmação antes de chegar aqui. */
  const deleteMutation = useMutation({
    mutationFn: (leadId: string) => {
      if (!companyId) throw new Error('Workspace não carregado.');
      return deleteLead({ leadId, companyId });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['leads'] });
      setLeadToDelete(null);
      toast.success('Lead excluído');
    },
    onError: (e: Error) => toast.error(e.message || 'Não foi possível excluir o lead.'),
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: () => {
      if (!companyId) throw new Error('Workspace não carregado.');
      return deleteLeads({ leadIds: selecionados.map((l) => l.id), companyId });
    },
    onSuccess: async (count) => {
      await queryClient.invalidateQueries({ queryKey: ['leads'] });
      setSelectedIds([]);
      setConfirmBulkDelete(false);
      toast.success(count === 1 ? '1 lead excluído' : `${count} leads excluídos`);
    },
    onError: (e: Error) => toast.error(e.message || 'Não foi possível excluir os leads.'),
  });

  /* Enquanto não há dado, a tela mostra espera, nunca zero. `isPending` cobre
     também o instante em que a consulta ainda nem começou. */
  const carregando = leadsQuery.isPending || stagesQuery.isPending;
  const todos = useMemo(() => leadsQuery.data ?? [], [leadsQuery.data]);
  // Relógio da tela: renova quando a lista renova, para "há 3 h" e os grupos de data baterem entre si.
  const agora = useMemo(() => Date.now(), [leadsQuery.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const ctx = { agora, usuarioId: currentUserId };
  const leads = filtrarLeads(todos, filtros, ctx);
  const contar = (m: Partial<FiltrosDaLista>) => contarCom(todos, filtros, m, ctx);

  const entrada = stages.find((s) => s.is_entry) ?? null;
  const naEntrada = entrada ? filtrarLeads(todos, { ...filtros, etapa: entrada.id }, ctx) : [];
  const maisAntigo = naEntrada.reduce((d, l) => Math.max(d, diasNaEtapa(l, agora)), 0);

  const focos: Foco[] = [
    { chave: '24h', rotulo: 'chegaram nas últimas 24 h', n: contar({ periodo: '24h' }), ativo: filtros.periodo === '24h', aoClicar: () => alternar('periodo', '24h') },
    { chave: '7d', rotulo: 'chegaram nos últimos 7 dias', n: contar({ periodo: '7d' }), ativo: filtros.periodo === '7d', aoClicar: () => alternar('periodo', '7d') },
    ...(entrada ? [{
      chave: 'entrada', rotulo: `na etapa “${entrada.name}”`, n: naEntrada.length, espera: true,
      nota: maisAntigo >= 1 ? `o mais antigo há ${maisAntigo} ${maisAntigo === 1 ? 'dia' : 'dias'}` : undefined,
      ativo: filtros.etapa === entrada.id, aoClicar: () => alternar('etapa', entrada.id),
    }] : []),
    { chave: 'sem', rotulo: 'sem responsável', n: contar({ responsavel: 'unassigned' }), espera: true, ativo: filtros.responsavel === 'unassigned', aoClicar: () => alternar('responsavel', 'unassigned') },
  ];

  const origensDoFiltro = distribuir(filtrarLeads(todos, { ...filtros, origem: 'all' }, ctx), getLeadOrigin);

  const barra: FiltroDaBarra[] = [
    {
      campo: 'Canal', todos: 'Todos os canais', valor: filtros.canal, aoMudar: (canal) => mudar({ canal }),
      opcoes: distribuir(todos, chaveDoCanal).map((c) => ({ valor: c.valor, rotulo: rotuloDoCanalDeOrigem(c.valor), n: contar({ canal: c.valor }) })),
    },
    {
      campo: originLabel, todos: `Todas as opções de ${originLabel.toLowerCase()}`, valor: filtros.origem, aoMudar: (origem) => mudar({ origem }),
      opcoes: distribuir(todos, getLeadOrigin).map((o) => ({ valor: o.valor, rotulo: o.valor, n: contar({ origem: o.valor }) })),
    },
    {
      campo: 'Responsável', todos: 'Todos os responsáveis', valor: filtros.responsavel, aoMudar: (responsavel) => mudar({ responsavel }),
      opcoes: [
        { valor: 'mine', rotulo: 'Meus leads', n: contar({ responsavel: 'mine' }) },
        { valor: 'unassigned', rotulo: 'Sem responsável', n: contar({ responsavel: 'unassigned' }) },
        ...equipe.filter((m) => m.userId !== currentUserId).map((m) => ({ valor: m.userId, rotulo: m.nome, n: contar({ responsavel: m.userId }) })),
      ],
    },
    /* Temperatura só aparece onde alguém classificou de fato: `cold` é o padrão da
       coluna, e um filtro em que todos são "frio" não separa ninguém. */
    ...(todos.some((l) => ['hot', 'warm'].includes(temperaturaGravada(l) ?? '')) ? [{
      campo: 'Temperatura', todos: 'Todas as temperaturas', valor: filtros.temperatura,
      aoMudar: (v: string) => mudar({ temperatura: v as FiltrosDaLista['temperatura'] }),
      opcoes: (['hot', 'warm', 'cold'] as const).map((v) => ({ valor: v, rotulo: ROTULO_DE_TEMPERATURA[v], n: contar({ temperatura: v }) })),
    }] : []),
  ];

  const ligados: FiltroLigado[] = [
    ...(filtros.etapa !== 'all' ? [{ rotulo: stages.find((s) => s.id === filtros.etapa)?.name ?? 'Etapa', aoTirar: () => mudar({ etapa: 'all' }) }] : []),
    ...(filtros.periodo !== 'all' ? [{ rotulo: filtros.periodo === '24h' ? 'Últimas 24 h' : 'Últimos 7 dias', aoTirar: () => mudar({ periodo: 'all' }) }] : []),
    ...barra.filter((f) => f.valor !== 'all').map((f) => ({
      rotulo: f.opcoes.find((o) => o.valor === f.valor)?.rotulo ?? f.campo,
      aoTirar: () => f.aoMudar('all'),
    })),
  ];
  const limpar = () => { setFiltros(SEM_FILTRO); setSearch(''); setBuscaAplicada(''); };
  const filtrando = ligados.length > 0 || buscaAplicada.trim() !== '';

  /* Paginação.
     489 leads renderizavam de uma vez — 489 linhas no DOM, cada uma com
     menu, caixa e etiquetas. Além do custo, uma lista sem fim não tem onde
     o olho descansar. 50 por página é o padrão: cabe numa rolada e ainda
     mostra bastante. */
  const [porPagina, setPorPagina] = useState(50);
  const [pagina, setPagina] = useState(1);
  const totalPaginas = Math.max(1, Math.ceil(leads.length / porPagina));
  /* Mudar filtro com a página 7 aberta deixaria a tela vazia sem explicação; e a
     seleção cai junto, para a exclusão em lote nunca levar o que saiu da vista. */
  useEffect(() => { setPagina(1); setSelectedIds([]); }, [filtros, buscaAplicada, porPagina]);
  const paginaAtual = Math.min(pagina, totalPaginas);
  const inicio = (paginaAtual - 1) * porPagina;
  const leadsDaPagina = leads.slice(inicio, inicio + porPagina);
  // Só conta o que ainda está na lista filtrada: nada fora da vista é alterado ou excluído.
  const selecionados = leads.filter((l) => selectedIds.includes(l.id));
  const totalPorGrupo = new Map(agruparPorChegada(leads, agora).map((g) => [g.titulo, g.leads.length]));

  /* A ficha abre com um clique. Quem tem o costume do duplo clique mandaria o
     segundo no fundo escuro e fecharia o que acabou de abrir: por um instante o
     fechamento é ignorado. */
  const abertaEm = useRef(0);
  const abrirFicha = (lead: LeadRow) => { abertaEm.current = Date.now(); setDetailLead(lead); };
  const fecharFicha = () => {
    if (Date.now() - abertaEm.current <= 400) return;
    setDetailLead(null);
    if (idNaUrl) navigate({ to: '/leads', replace: true });
  };

  /* `/leads/<id>` (link copiado, lead recém-criado, "abrir o existente") mostra a
     lista com a ficha aberta. Busca à parte: o lead pode estar fora da busca atual. */
  const { id: idNaUrl } = useParams({ strict: false }) as { id?: string };
  const daUrl = useQuery({
    queryKey: ['lead-da-url', companyId, idNaUrl],
    queryFn: () => getLead(idNaUrl ?? '', companyId ?? ''),
    enabled: Boolean(companyId && idNaUrl),
  });
  useEffect(() => {
    if (!idNaUrl || !(daUrl.isSuccess || daUrl.isError)) return;
    if (daUrl.data) { abrirFicha(daUrl.data); return; }
    toast.error(daUrl.isError ? 'Não deu para abrir esse lead. Tente de novo.' : 'Esse lead não existe ou é de outra empresa.');
    navigate({ to: '/leads', replace: true });
  }, [idNaUrl, daUrl.data, daUrl.isSuccess, daUrl.isError]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCreateLead = () => {
    if (!form.name.trim() && !form.email.trim() && !form.phone.trim()) {
      toast.error('Informe ao menos nome, e-mail ou telefone.');
      return;
    }
    createMutation.mutate();
  };

  const handleExportCSV = () => {
    if (leads.length === 0) {
      toast.error('Nenhum lead para exportar.');
      return;
    }

    const headers = ['Nome', 'Email', 'Telefone', 'Empresa', 'Origem', 'Etapa', 'Temperatura', 'Score', 'Atribuído', 'Criado em'];
    const rows = leads.map(l => [
      getLeadDisplayName(l),
      l.email || '',
      l.phone || '',
      getLeadCompanyName(l) || '',
      l.source || '',
      // Nome da etapa do funil, não o status cru: a planilha precisa dizer
      // "Visita agendada", que é o que o corretor vê na tela.
      stages.find((s) => s.id === (l as { stage_id?: string | null }).stage_id)?.name ?? 'Sem etapa',
      formatLabel(getLeadTemperature(l)),
      getLeadScore(l),
      l.assigned_to ? equipe.find((m) => m.userId === l.assigned_to)?.nome ?? l.assigned_to : 'N/A',
      formatDate(l.created_at)
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map(r => r.map(c => celulaCsv(c)).join(','))
    ].join('\n');

    const blob = new Blob([`\ufeff${csvContent}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `leads-${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Arquivo CSV gerado com sucesso.');
  };

  return (
    <div className="space-y-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-[13px]">
        <h1 className="titulo-da-tela text-[26px] font-bold leading-[34px] tracking-tight text-foreground">Leads</h1>

        <div className="flex items-center gap-2">
          <Button asChild variant="outline" className="h-11 gap-2 font-bold md:h-10">
            <Link to="/atender">
              <PhoneForwarded className="h-4 w-4" /> Atender agora
            </Link>
          </Button>
          {podeExportarDados && (
          <Button 
            variant="outline" 
            className="h-11 gap-2 font-bold md:h-10"
            aria-label="Exportar CSV"
            onClick={handleExportCSV}
          >
            <Download className="h-4 w-4" />
            <span className="hidden sm:inline">Exportar CSV</span>
          </Button>
          )}

          <Dialog open={isDialogOpen && !leitura} onOpenChange={setIsDialogOpen}>
            {!leitura && (
              <DialogTrigger asChild>
                <Button className="h-11 gap-2 font-bold md:h-10">
                  <Plus className="h-4 w-4" />
                  Novo lead
                </Button>
              </DialogTrigger>
            )}
          <DialogContent className="sm:max-w-[560px]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-xl font-bold">
                <UserPlus className="h-5 w-5 text-muted-foreground" />
                Criar lead manual
              </DialogTitle>
              <DialogDescription>
                Use para leads recebidos fora dos formulários, quizzes ou integrações automáticas.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-4 sm:grid-cols-2">
              <LeadField label="Nome completo">
                <Input value={form.name} onChange={(event) => setFormField('name', event.target.value, setForm)} placeholder="Maria Silva" />
              </LeadField>
              <LeadField label="E-mail">
                <Input value={form.email} type="email" onChange={(event) => setFormField('email', event.target.value, setForm)} placeholder="maria@empresa.com" />
              </LeadField>
              <LeadField label="Telefone">
                <Input value={form.phone} onChange={(event) => setFormField('phone', event.target.value, setForm)} placeholder="(11) 99999-0000" />
              </LeadField>
              <LeadField label="Empresa">
                <Input value={form.companyName} onChange={(event) => setFormField('companyName', event.target.value, setForm)} placeholder="Empresa / Recanto" />
              </LeadField>
              <div className="space-y-2 sm:col-span-2">
                <Label className="text-xs font-bold uppercase text-muted-foreground">Origem</Label>
                <Select value={form.source} onValueChange={(value) => setFormField('source', value, setForm)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione a origem" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="manual">Manual</SelectItem>
                    <SelectItem value="referral">Indicação</SelectItem>
                    <SelectItem value="inbound">Inbound</SelectItem>
                    <SelectItem value="cold_outreach">Prospecção ativa</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setIsDialogOpen(false)} disabled={createMutation.isPending}>Cancelar</Button>
              <Button className="gap-2 font-bold" onClick={handleCreateLead} disabled={createMutation.isPending}>
                {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Criar lead
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        </div>
      </div>

      <ResumoDeLeads
        carregando={carregando}
        focos={focos}
        origens={origensDoFiltro.slice(0, 3).map((o) => ({ nome: o.valor, n: o.n }))}
        totalComOrigem={origensDoFiltro.reduce((s, o) => s + o.n, 0)}
        origemAtiva={filtros.origem}
        aoEscolherOrigem={(nome) => alternar('origem', nome)}
      />

      <NavegacaoDeLeads
        carregando={carregando}
        etapas={[
          { id: 'all', nome: 'Todas', n: contar({ etapa: 'all' }) },
          ...stages.map((s) => ({ id: s.id, nome: s.name, cor: s.color, n: contar({ etapa: s.id }) })),
        ]}
        etapaAtiva={filtros.etapa}
        aoMudarEtapa={(etapa) => mudar({ etapa })}
        busca={search}
        aoBuscar={setSearch}
        filtros={barra}
        ligados={ligados}
        aoLimpar={limpar}
        filtrando={filtrando && !carregando}
        resultado={carregando ? 'Carregando leads…' : `${leads.length} ${leads.length === 1 ? 'lead' : 'leads'}${filtrando && leads.length !== todos.length ? ` de ${todos.length}` : ''}`}
        acoes={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="hidden h-10 gap-2 bg-card md:inline-flex">
                <Columns3 className="h-4 w-4" />
                Colunas
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {COLUMNS.filter((c) => !c.locked).map((c) => (
                <DropdownMenuCheckboxItem
                  key={c.id}
                  checked={visibleCols.includes(c.id)}
                  onCheckedChange={() => toggleColumn(c.id)}
                  onSelect={(e) => e.preventDefault()}
                >
                  {c.id === 'origem' ? originLabel : c.label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      {/* Barra só aparece com algo selecionado. */}
      {selecionados.length > 0 && (
        <div className="cartao sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-primary/25 px-4 py-3 shadow-md">
          <span className="flex flex-wrap items-center gap-x-3 text-sm font-semibold">
            {selecionados.length === 1 ? '1 lead selecionado' : `${selecionados.length} leads selecionados`}
            {selecionados.length < leads.length && leads.length <= TETO_DO_LOTE && (
              <button type="button" className="min-h-11 font-semibold text-primary hover:underline md:min-h-0" onClick={() => setSelectedIds(leads.map((l) => l.id))}>
                Selecionar todos os {leads.length}
              </button>
            )}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {!leitura && companyId && (
              <AcoesEmLote companyId={companyId} selecionados={selecionados} aoConcluir={(falhas) => setSelectedIds(falhas)} />
            )}
            <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>
              Limpar seleção
            </Button>
            {podeExcluir && selecionados.length <= TETO_DE_EXCLUSAO && (
              <Button
                variant="destructive"
                size="sm"
                className="gap-2"
                onClick={() => setConfirmBulkDelete(true)}
              >
                <Trash2 className="h-4 w-4" />
                Excluir selecionados
              </Button>
            )}
          </div>
          {/* Exclusão não tem volta: acima disso, só em partes. */}
          {podeExcluir && selecionados.length > TETO_DE_EXCLUSAO && (
            <p className="w-full text-xs text-muted-foreground">Para excluir, selecione até {TETO_DE_EXCLUSAO} por vez.</p>
          )}
        </div>
      )}

      <div className="cartao @container shrink-0">
        {carregando ? (
          <div className="space-y-2 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : leadsQuery.isError && !leadsQuery.data ? (
          <Vazio titulo="Não deu para carregar os leads." texto="Confira a conexão e tente de novo." acao={<Button variant="outline" onClick={() => leadsQuery.refetch()}>Tentar de novo</Button>} />
        ) : leads.length === 0 ? (
          filtrando
            ? <Vazio titulo="Nenhum lead com esses filtros." texto="Tire um filtro ou limpe tudo para ver a lista." acao={<Button variant="outline" onClick={limpar}>Limpar filtros</Button>} />
            : <Vazio titulo="Nenhum lead ainda." texto="Os contatos de formulários, quizzes e anúncios aparecem aqui assim que chegam." />
        ) : (
          (() => {
            const lista = {
              leads: leadsDaPagina,
              totalPorGrupo,
              agora,
              colunas: COLUMNS.filter((c) => visibleCols.includes(c.id)).map((c) => ({ id: c.id, label: c.id === 'origem' ? originLabel : c.label })),
              etapas: stages,
              nomeDe,
              selecionados: selectedIds,
              aoSelecionar: (id: string) => setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])),
              aoSelecionarPagina: (marcar: boolean) => setSelectedIds(marcar ? leadsDaPagina.map((l) => l.id) : []),
              aoAbrir: abrirFicha,
              aoExcluir: podeExcluir ? (l: LeadRow) => setLeadToDelete(l) : undefined,
            };
            return (
              <>
                {/* Quem decide é a largura do cartão, não a da janela: o menu lateral come 256 px. */}
                <div className="hidden overflow-x-auto @min-[820px]:block"><TabelaDeLeads {...lista} /></div>
                <div className="@min-[820px]:hidden"><CartoesDeLeads {...lista} /></div>
              </>
            );
          })()
        )}
        <RodapeDaTabela
          total={carregando ? 0 : leads.length}
          inicio={inicio}
          quantidade={leadsDaPagina.length}
          pagina={paginaAtual}
          totalPaginas={totalPaginas}
          porPagina={porPagina}
          aoMudarPagina={setPagina}
          aoMudarPorPagina={setPorPagina}
        />
      </div>

      <LeadDetailDialog
        lead={detailLead}
        open={detailLead !== null}
        onOpenChange={(o) => !o && fecharFicha()}
        originLabel={originLabel}
        /* Mantém o lead em memória alinhado com o que foi salvo: sem isso,
           fechar e reabrir mostraria a etapa antiga até o refetch chegar. */
        onStatusChange={(leadId, status) =>
          setDetailLead((prev) => (prev && prev.id === leadId ? { ...prev, status } : prev))
        }
        /* A ficha salva direto no banco; a linha aberta em memória precisa
           acompanhar, senão fechar e reabrir mostraria o valor antigo. */
        onLeadUpdated={(updated) =>
          setDetailLead((prev) => (prev && prev.id === updated.id ? updated : prev))
        }
      />

      {/* Exclusão é irreversível e leva o histórico junto, então o diálogo diz
          o nome de quem vai sumir — "Excluir este lead?" some no automático de
          quem clica rápido. */}
      <AlertDialog open={leadToDelete !== null} onOpenChange={(o) => !o && setLeadToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Excluir {toTitleCase(getLeadDisplayName(leadToDelete ?? ({} as LeadRow))) || 'este lead'}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Some junto tudo que está preso a ele: anotações, anexos, etiquetas,
              histórico e mensagens de WhatsApp. Não dá para desfazer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (leadToDelete) deleteMutation.mutate(leadToDelete.id);
              }}
            >
              {deleteMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Excluir definitivamente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* No lote não dá pra nomear cada um, então o número é o freio: quem
          selecionou sem querer vê "43" e para. */}
      <AlertDialog open={confirmBulkDelete} onOpenChange={setConfirmBulkDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Excluir {selecionados.length}{' '}
              {selecionados.length === 1 ? 'lead' : 'leads'}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Some junto tudo que está preso a eles: anotações, anexos,
              etiquetas, histórico e mensagens de WhatsApp. Não dá para desfazer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={bulkDeleteMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => { e.preventDefault(); bulkDeleteMutation.mutate(); }}
            >
              {bulkDeleteMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Excluir definitivamente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function LeadField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <Label className="text-xs font-bold uppercase text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

/** Lista sem linhas: diz o que houve e o que fazer. */
function Vazio({ titulo, texto, acao }: { titulo: string; texto: string; acao?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 px-[21px] py-[55px] text-center">
      <p className="text-sm font-semibold">{titulo}</p>
      <p className="max-w-[34ch] text-[13px] text-muted-foreground">{texto}</p>
      {acao && <div className="mt-2">{acao}</div>}
    </div>
  );
}

function setFormField(field: keyof LeadFormState, value: string, setForm: Dispatch<SetStateAction<LeadFormState>>) {
  setForm((current) => ({ ...current, [field]: value }));
}

function formatLabel(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(new Date(value));
}

/**
 * Rodapé da tabela: quantos por página, onde estamos, e como andar.
 *
 * A contagem vem antes dos botões porque a pergunta que se faz aqui é "ainda
 * falta muito?", não "qual é a próxima". E diz o total filtrado, não o total
 * da base — o número que corresponde ao que está na tela.
 */
function RodapeDaTabela({
  total, inicio, quantidade, pagina, totalPaginas, porPagina, aoMudarPagina, aoMudarPorPagina,
}: {
  total: number;
  inicio: number;
  quantidade: number;
  pagina: number;
  totalPaginas: number;
  porPagina: number;
  aoMudarPagina: (p: number) => void;
  aoMudarPorPagina: (n: number) => void;
}) {
  if (total === 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {inicio + 1}–{inicio + quantidade} de {total}
        </span>
        <span className="text-muted-foreground/50">·</span>
        <Select value={String(porPagina)} onValueChange={(v) => aoMudarPorPagina(Number(v))}>
          <SelectTrigger className="h-11 w-[4.5rem] text-xs md:h-7" aria-label="Leads por página">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[10, 25, 50, 100, 200].map((n) => (
              <SelectItem key={n} value={String(n)}>{n}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span>por página</span>
      </div>

      <div className="flex items-center gap-1">
        <Button
          variant="outline" size="sm" className="h-11 min-w-11 px-2.5 md:h-8 md:min-w-0" aria-label="Página anterior"
          disabled={pagina <= 1}
          onClick={() => aoMudarPagina(pagina - 1)}
        >
          <ChevronLeft className="h-4 w-4" />
          <span className="ml-1 hidden sm:inline">Anterior</span>
        </Button>
        <span className="px-2 text-xs tabular-nums text-muted-foreground">
          {pagina} / {totalPaginas}
        </span>
        <Button
          variant="outline" size="sm" className="h-11 min-w-11 px-2.5 md:h-8 md:min-w-0" aria-label="Próxima página"
          disabled={pagina >= totalPaginas}
          onClick={() => aoMudarPagina(pagina + 1)}
        >
          <span className="mr-1 hidden sm:inline">Próxima</span>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
