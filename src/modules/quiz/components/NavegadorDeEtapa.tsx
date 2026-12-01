import { ChevronLeft, ChevronRight, ListOrdered } from "lucide-react";
import type { ResumoDaEtapa } from "../lib/trilhaDeEtapas";

/**
 * Navegação de etapas do celular: uma linha, três alvos grandes.
 *
 * A trilha de cartões mostra um cartão e meio em 390px. Aqui a etapa atual aparece inteira,
 * as setas andam e o meio abre a lista completa.
 */
export function NavegadorDeEtapa({
  etapas,
  etapaAtualId,
  onEscolher,
  onAbrirLista,
}: {
  etapas: ResumoDaEtapa[];
  etapaAtualId: string | null;
  onEscolher: (stepId: string) => void;
  onAbrirLista?: () => void;
}) {
  if (etapas.length === 0) return null;
  const atual = Math.max(0, etapas.findIndex((e) => e.id === etapaAtualId));
  const etapa = etapas[atual];
  const seta = (direcao: -1 | 1, rotulo: string, Icone: typeof ChevronLeft) => {
    const alvo = etapas[atual + direcao];
    return (
      <button
        type="button"
        onClick={() => alvo && onEscolher(alvo.id)}
        disabled={!alvo}
        aria-label={rotulo}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] text-white/70 active:bg-white/10 disabled:opacity-25"
      >
        <Icone className="h-5 w-5" />
      </button>
    );
  };
  return (
    <div className="flex shrink-0 items-center gap-1 border-b border-white/10 px-2 py-1.5">
      {seta(-1, "Etapa anterior", ChevronLeft)}
      <button
        type="button"
        onClick={onAbrirLista}
        aria-label={`Etapa ${etapa.numero} de ${etapas.length}: ${etapa.nome}. Ver todas as etapas`}
        className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-[13px] bg-white/[0.08] px-[13px] text-left active:bg-white/[0.14]"
      >
        <span aria-hidden="true" className="h-[21px] w-[3px] shrink-0 rounded-full" style={{ background: etapa.tinta }} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold leading-[18px] text-white">{etapa.nome}</span>
          <span className="block truncate text-[11px] leading-[13px] text-white/65">
            Etapa {etapa.numero} de {etapas.length} · {etapa.rotuloDaNatureza}
            {etapa.percentual !== null && ` · ${etapa.percentual}% avançam`}
          </span>
        </span>
        <ListOrdered className="h-4 w-4 shrink-0 text-white/55" aria-hidden="true" />
      </button>
      {seta(1, "Próxima etapa", ChevronRight)}
    </div>
  );
}
