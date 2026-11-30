import type { ReactNode } from 'react';
import { Search, X } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

export interface AbaDeEtapa { id: string; nome: string; cor?: string; n: number }

export interface OpcaoDeFiltro { valor: string; rotulo: string; n?: number }

export interface FiltroDaBarra {
  campo: string;
  valor: string;
  /** Texto do item "sem filtro". */
  todos: string;
  opcoes: OpcaoDeFiltro[];
  aoMudar: (v: string) => void;
}

export interface FiltroLigado { rotulo: string; aoTirar: () => void }

/**
 * Navegação da lista: as etapas do funil como abas (onde estou), depois busca e
 * filtros (o que procuro) e, só quando há filtro, o que está ligado.
 * Acompanha a rolagem em telas altas.
 */
export function NavegacaoDeLeads({
  carregando, etapas, etapaAtiva, aoMudarEtapa, busca, aoBuscar, filtros, ligados, aoLimpar, resultado, filtrando, acoes,
}: {
  carregando: boolean;
  etapas: AbaDeEtapa[];
  etapaAtiva: string;
  aoMudarEtapa: (id: string) => void;
  busca: string;
  aoBuscar: (v: string) => void;
  filtros: FiltroDaBarra[];
  ligados: FiltroLigado[];
  aoLimpar: () => void;
  /** "12 de 150 leads". */
  resultado: string;
  filtrando: boolean;
  acoes?: ReactNode;
}) {
  return (
    <div className="sup-tonal z-20 space-y-2 py-2 [@media(min-width:768px)_and_(min-height:700px)]:sticky [@media(min-width:768px)_and_(min-height:700px)]:-top-6">
      <nav aria-label="Etapas do funil" className="cartao flex gap-[5px] overflow-x-auto p-[5px]">
        {carregando && [0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-11 w-[89px] shrink-0 rounded-[11px] md:h-[34px]" />)}
        {!carregando && etapas.map((e) => {
          const ativa = etapaAtiva === e.id;
          return (
            <button
              key={e.id}
              type="button"
              aria-current={ativa ? 'true' : undefined}
              onClick={() => aoMudarEtapa(e.id)}
              className={cn(
                'flex min-h-11 shrink-0 items-center gap-2 rounded-[11px] px-[13px] text-[13px] font-medium transition-colors md:min-h-[34px]',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                ativa ? 'bg-[var(--selecao-suave)] text-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
            >
              {e.cor && <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: e.cor }} />}
              <span className="whitespace-nowrap">{e.nome}</span>
              <span className={cn('tabular-nums', ativa ? 'font-semibold' : 'text-muted-foreground')}>{e.n}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[233px] flex-[1.618_1_0%] max-sm:basis-full">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busca}
            type="search"
            aria-label="Buscar lead"
            onChange={(e) => aoBuscar(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') aoBuscar(''); }}
            placeholder="Buscar por nome, e-mail ou telefone…"
            className="h-11 bg-card pl-10 md:h-10"
          />
        </div>
        {/* No celular os filtros correm de lado numa linha só, com o nome inteiro. */}
        <div className="contents max-sm:-mx-[13px] max-sm:flex max-sm:w-[calc(100%+26px)] max-sm:gap-2 max-sm:overflow-x-auto max-sm:px-[13px]">
        {filtros.map((f) => {
          const ativo = f.valor !== 'all';
          const escolhida = f.opcoes.find((o) => o.valor === f.valor)?.rotulo;
          return (
            <Select key={f.campo} value={f.valor} onValueChange={f.aoMudar}>
              <SelectTrigger
                aria-label={f.campo}
                className={cn('h-11 min-w-[104px] flex-[0.618_1_0%] gap-2 bg-card max-sm:w-auto max-sm:flex-none sm:min-w-[144px] md:h-10', ativo && 'border-[var(--selecao-borda)] bg-[var(--selecao-suave)]')}
              >
                {/* Nome do campo quando nada está filtrado; o valor quando está. */}
                <SelectValue><span className="truncate">{ativo ? (escolhida ?? f.campo) : f.campo}</span></SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{f.todos}</SelectItem>
                {f.opcoes.map((o) => (
                  <SelectItem key={o.valor} value={o.valor}>
                    {o.rotulo}{o.n !== undefined && <span className="ml-2 tabular-nums text-muted-foreground">{o.n}</span>}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          );
        })}
        </div>
        {acoes}
      </div>

      {/* Sem filtro a contagem já está na aba "Todas": a linha só ocupa espaço quando diz algo novo. */}
      <div className={cn('flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground', !filtrando && 'sr-only')}>
        <span aria-live="polite" className="tabular-nums">{resultado}</span>
        {ligados.map((f) => (
          <button
            key={f.rotulo}
            type="button"
            onClick={f.aoTirar}
            aria-label={`Tirar filtro ${f.rotulo}`}
            className="inline-flex min-h-8 max-w-[233px] items-center gap-[5px] rounded-full bg-[var(--selecao-suave)] pl-[13px] pr-2 font-medium text-foreground hover:bg-[var(--selecao-borda)]"
          >
            <span className="truncate">{f.rotulo}</span><X className="h-3.5 w-3.5 shrink-0" />
          </button>
        ))}
        {ligados.length > 0 && (
          <button type="button" onClick={aoLimpar} className="min-h-8 px-[5px] font-medium text-primary hover:underline">Limpar tudo</button>
        )}
      </div>
    </div>
  );
}
