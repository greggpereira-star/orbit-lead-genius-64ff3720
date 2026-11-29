import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export interface Foco {
  chave: string;
  rotulo: string;
  n: number;
  nota?: string;
  /** Cor no número só quando ele carrega estado (alguém esperando). */
  espera?: boolean;
  ativo: boolean;
  aoClicar: () => void;
}

export interface OrigemDoResumo { nome: string; n: number }

/**
 * Topo da tela de Leads em proporção áurea: à esquerda (1,618) o que pede
 * atenção, cada número filtra a lista; à direita (1) de onde os leads vêm.
 */
export function ResumoDeLeads({
  carregando, focos, origens, totalComOrigem, origemAtiva, aoEscolherOrigem,
}: {
  carregando: boolean;
  focos: Foco[];
  origens: OrigemDoResumo[];
  /** Soma de todas as origens, não só das mostradas: é a base das barras. */
  totalComOrigem: number;
  origemAtiva: string;
  aoEscolherOrigem: (nome: string) => void;
}) {
  if (carregando) return <ResumoCarregando />;
  return (
    <section aria-label="Resumo dos leads" className="grid gap-[13px] lg:grid-cols-[minmax(0,1.618fr)_minmax(0,1fr)]">
      <div role="group" aria-label="Filtrar por situação" className="cartao grid grid-cols-2 gap-[5px] p-2 sm:grid-cols-4">
        {focos.map((f) => (
          <button
            key={f.chave}
            type="button"
            aria-pressed={f.ativo}
            disabled={f.n === 0 && !f.ativo}
            onClick={f.aoClicar}
            className={cn(
              'flex min-h-[55px] flex-col items-start justify-center rounded-xl px-[13px] py-[5px] text-left transition-colors sm:min-h-[89px] sm:py-2',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              'enabled:hover:bg-muted/60 disabled:cursor-default',
              f.ativo && 'bg-[var(--selecao-suave)] ring-2 ring-inset ring-[var(--selecao-anel)] enabled:hover:bg-[var(--selecao-suave)]',
            )}
          >
            <span
              className={cn(
                'text-[26px] font-semibold leading-none tracking-[-0.025em] tabular-nums sm:text-[34px]',
                f.n === 0 && 'text-muted-foreground',
                f.espera && f.n > 0 && 'text-[var(--aviso)]',
              )}
            >
              {f.n}
            </span>
            <span className="mt-[5px] text-[13px] leading-[17px] text-muted-foreground">{f.rotulo}</span>
            {f.nota && <span className="text-xs font-medium leading-4">{f.nota}</span>}
          </button>
        ))}
      </div>

      {/* No celular a origem fica só no filtro: aqui empurraria o primeiro lead para fora da tela. */}
      <div className="cartao hidden flex-col justify-center p-2 sm:flex">
        <h2 className="px-2 text-xs font-medium leading-5 text-muted-foreground">De onde vêm</h2>
        {origens.length === 0 ? (
          <p className="px-2 py-2 text-[13px] text-muted-foreground">Nenhum formulário ou quiz nestes leads.</p>
        ) : (
          <ul className="grid gap-[3px]">
            {origens.map((o) => (
              <li key={o.nome}>
                <button
                  type="button"
                  aria-pressed={origemAtiva === o.nome}
                  onClick={() => aoEscolherOrigem(o.nome)}
                  className={cn(
                    'relative flex min-h-[26px] w-full items-center justify-between gap-[13px] overflow-hidden rounded-lg px-2 text-left',
                    'hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                    origemAtiva === o.nome && 'ring-2 ring-inset ring-[var(--selecao-anel)]',
                  )}
                >
                  {/* A barra fica atrás do texto: mostra a proporção sem gastar uma linha. */}
                  <span aria-hidden="true" className="absolute inset-y-0 left-0 rounded-lg bg-foreground/[0.06]" style={{ width: `${totalComOrigem ? Math.max(2, (o.n / totalComOrigem) * 100) : 0}%` }} />
                  <span className="relative truncate text-[13px] font-medium" title={o.nome}>{o.nome}</span>
                  <span className="relative text-[13px] font-semibold tabular-nums">{o.n}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Mesmo tamanho do resumo pronto e nenhum número: um zero provisório parece que os leads sumiram. */
function ResumoCarregando() {
  return (
    <section aria-label="Resumo dos leads" aria-busy="true" className="grid gap-[13px] lg:grid-cols-[minmax(0,1.618fr)_minmax(0,1fr)]">
      <div className="cartao grid grid-cols-2 gap-[5px] p-2 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex min-h-[55px] flex-col justify-center gap-2 px-[13px] py-[5px] sm:min-h-[89px] sm:py-2">
            <Skeleton className="h-[26px] w-[55px] sm:h-[34px]" />
            <Skeleton className="h-[13px] w-full max-w-[89px]" />
          </div>
        ))}
      </div>
      <div className="cartao hidden flex-col justify-center gap-[3px] p-2 sm:flex">
        <h2 className="px-2 text-xs font-medium leading-5 text-muted-foreground">De onde vêm</h2>
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[26px] w-full" />)}
      </div>
    </section>
  );
}
