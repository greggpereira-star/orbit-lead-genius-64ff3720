import { ArrowDown, ArrowUp, Eye, ListOrdered, Palette, Pencil, Plus, Trash2, Workflow, X } from "lucide-react";

/**
 * As ações do construtor ao alcance do polegar.
 *
 * Sem bloco escolhido: montar o funil. Com bloco escolhido: mexer nele. Arrastar dentro da prévia
 * não funciona bem no toque (o gesto disputa com a rolagem), então mover é por seta.
 */
export function BarraDoEditor({
  bloco,
  onEditar,
  onSubir,
  onDescer,
  onExcluir,
  onSoltar,
  onEtapas,
  onNovoBloco,
  onFluxo,
  onDesign,
  onPrevia,
}: {
  /** Presente quando há um bloco escolhido. `onSubir`/`onDescer` ausentes = já está na ponta. */
  bloco: { nome: string } | null;
  onEditar: () => void;
  onSubir?: () => void;
  onDescer?: () => void;
  onExcluir: () => void;
  onSoltar: () => void;
  onEtapas: () => void;
  onNovoBloco: () => void;
  onFluxo: () => void;
  onDesign: () => void;
  onPrevia: () => void;
}) {
  const casca = "shrink-0 border-t bg-card pb-[env(safe-area-inset-bottom)] lg:hidden";
  const item =
    "flex h-[55px] min-w-0 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted-foreground active:bg-muted disabled:opacity-30";

  if (bloco) {
    return (
      <div className={casca} role="toolbar" aria-label="Ações do bloco">
        <div className="flex items-center gap-2 px-[13px] pt-1">
          <p className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
            Bloco escolhido: <strong className="font-semibold text-foreground">{bloco.nome}</strong>
          </p>
          <button type="button" onClick={onSoltar} aria-label="Soltar o bloco" className="-mr-[13px] flex h-8 w-11 items-center justify-center text-muted-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-[1.618fr_1fr_1fr_1fr] items-center gap-1 px-2 pb-1">
          <button type="button" onClick={onEditar} className="flex h-11 items-center justify-center gap-2 rounded-[13px] bg-primary text-sm font-semibold text-primary-foreground">
            <Pencil className="h-4 w-4" /> Editar
          </button>
          <button type="button" onClick={onSubir} disabled={!onSubir} className={item}>
            <ArrowUp className="h-5 w-5" /> Subir
          </button>
          <button type="button" onClick={onDescer} disabled={!onDescer} className={item}>
            <ArrowDown className="h-5 w-5" /> Descer
          </button>
          <button type="button" onClick={onExcluir} className={`${item} text-destructive`}>
            <Trash2 className="h-5 w-5" /> Excluir
          </button>
        </div>
      </div>
    );
  }

  const atalho = (rotulo: string, Icone: typeof Eye, aoTocar: () => void) => (
    <button type="button" onClick={aoTocar} className={item}>
      <Icone className="h-[21px] w-[21px]" />
      <span className="max-w-full truncate">{rotulo}</span>
    </button>
  );

  return (
    <nav className={casca} aria-label="Ações do construtor">
      <div className="grid grid-cols-5 items-center">
        {atalho("Etapas", ListOrdered, onEtapas)}
        {atalho("Fluxo", Workflow, onFluxo)}
        <button type="button" onClick={onNovoBloco} className="flex h-[55px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-foreground">
          <span className="flex h-[34px] w-[55px] items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
            <Plus className="h-5 w-5" />
          </span>
          Bloco
        </button>
        {atalho("Design", Palette, onDesign)}
        {atalho("Prévia", Eye, onPrevia)}
      </div>
    </nav>
  );
}
