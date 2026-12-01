import { useMemo, useState } from "react";
import { ArrowRight, MoreVertical, Pencil, Plus, Split, Target, Trash2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BLOCK_LIBRARY } from "../blocks-library";
import { montarMapaDoQuiz, type EtapaDoMapa } from "../lib/mapaDoQuiz";
import { origensPossiveis, type OrigemDoSalto } from "../lib/edicaoDeSalto";
import type { QuizSchema } from "../types";
import type { QuizFlowActions } from "./QuizFlowView";

const porTipo = new Map(BLOCK_LIBRARY.map((d) => [d.type, d]));
const BLOCOS_A_VISTA = 3;

type Props = { schema: QuizSchema } & Pick<
  QuizFlowActions,
  "onRenameStep" | "onDeleteStep" | "onToggleGoal" | "onInsertStepAfter"
> & {
    onAbrirSalto: (origem: OrigemDoSalto) => void;
    onNovoSalto: (de: string, para: string) => void;
  };

/** O fluxograma do celular: uma etapa embaixo da outra, com os saltos escritos. */
export function MapaDoQuiz({ schema, onAbrirSalto, onNovoSalto, ...acoes }: Props) {
  const etapas = useMemo(
    () => montarMapaDoQuiz(schema, (tipo) => porTipo.get(tipo)?.category ?? "conteudo"),
    [schema],
  );
  const [escolhendoDestino, setEscolhendoDestino] = useState<EtapaDoMapa | null>(null);

  if (etapas.length === 0) {
    return (
      <p className="px-8 py-[55px] text-center text-sm text-muted-foreground">
        Adicione etapas ao quiz no editor para ver o fluxo.
      </p>
    );
  }

  return (
    <>
      <ol className="px-[13px] pb-[34px] pt-[13px]">
        {etapas.map((etapa, i) => (
          <li key={etapa.step.id}>
            <CartaoDaEtapa
              etapa={etapa}
              podeSaltar={origensPossiveis(schema, etapa.step).length > 0 && etapas.length > 1}
              onAbrirSalto={onAbrirSalto}
              onNovoSalto={() => setEscolhendoDestino(etapa)}
              {...acoes}
            />
            {/* O fio entre uma tela e a próxima é o caminho normal; o "+" insere ali. */}
            {i < etapas.length - 1 && (
              <div className="relative flex h-[55px] items-center justify-center">
                <span aria-hidden="true" className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-[var(--linha-firme)]" />
                {acoes.onInsertStepAfter && (
                  <button
                    type="button"
                    onClick={() => acoes.onInsertStepAfter?.(etapa.step.id)}
                    aria-label={`Inserir etapa depois de ${etapa.resumo.nome}`}
                    className="relative flex h-11 w-11 items-center justify-center"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--linha-firme)] bg-card text-muted-foreground">
                      <Plus className="h-4 w-4" />
                    </span>
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>

      {escolhendoDestino && (
        <Dialog open onOpenChange={(aberto) => !aberto && setEscolhendoDestino(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Saltar para onde?</DialogTitle>
              <DialogDescription>A partir de “{escolhendoDestino.resumo.nome}”.</DialogDescription>
            </DialogHeader>
            <ul className="space-y-2">
              {etapas
                .filter((e) => e.step.id !== escolhendoDestino.step.id)
                .map((e) => (
                  <li key={e.step.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onNovoSalto(escolhendoDestino.step.id, e.step.id);
                        setEscolhendoDestino(null);
                      }}
                      className="flex min-h-[55px] w-full items-center gap-[13px] rounded-[13px] border px-[13px] text-left active:bg-muted"
                    >
                      <Numero resumo={e.resumo} />
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{e.resumo.nome}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function Numero({ resumo }: { resumo: EtapaDoMapa["resumo"] }) {
  return (
    <span
      className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] text-sm font-bold tabular-nums text-foreground"
      style={{ background: `${resumo.tinta}33`, boxShadow: `inset 0 -2px 0 ${resumo.tinta}` }}
    >
      {resumo.numero}
    </span>
  );
}

function CartaoDaEtapa({
  etapa,
  podeSaltar,
  onAbrirSalto,
  onNovoSalto,
  onRenameStep,
  onDeleteStep,
  onToggleGoal,
  onInsertStepAfter,
}: {
  etapa: EtapaDoMapa;
  podeSaltar: boolean;
  onAbrirSalto: (origem: OrigemDoSalto) => void;
  onNovoSalto: () => void;
} & Pick<QuizFlowActions, "onRenameStep" | "onDeleteStep" | "onToggleGoal" | "onInsertStepAfter">) {
  const { step, resumo, blocos, saltos } = etapa;
  const [nome, setNome] = useState<string | null>(null);
  const confirmar = () => {
    if (nome === null) return;
    // Nome em branco volta a ser "Etapa N" nas três telas.
    onRenameStep?.(step.id, nome.trim() || undefined);
    setNome(null);
  };
  const escondidos = blocos.length - BLOCOS_A_VISTA;

  return (
    <article className={`rounded-[16px] border bg-card shadow-[var(--elevacao-1)] ${step.isGoal ? "border-[var(--sucesso-borda)]" : ""}`}>
      <div className="flex items-center gap-[13px] py-2 pl-[13px] pr-1">
        <Numero resumo={resumo} />
        {nome === null ? (
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold">{resumo.nome}</h2>
            <p className="truncate text-[11px] text-muted-foreground">
              {resumo.rotuloDaNatureza}
              {step.isGoal && <span className="font-semibold text-[var(--sucesso)]"> · meta de conversão</span>}
            </p>
          </div>
        ) : (
          <Input
            autoFocus
            value={nome}
            aria-label="Nome da etapa"
            placeholder={`Etapa ${resumo.numero}`}
            onChange={(e) => setNome(e.target.value)}
            onBlur={confirmar}
            onKeyDown={(e) => {
              if (e.key === "Enter") confirmar();
              if (e.key === "Escape") setNome(null);
            }}
            className="min-w-0 flex-1"
          />
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`Ações da etapa ${resumo.numero}`}>
              <MoreVertical className="h-5 w-5" />
            </Button>
          </DropdownMenuTrigger>
          {/* Sem devolver o foco ao botão: o campo de renomear precisa ficar com ele. */}
          <DropdownMenuContent align="end" className="w-60" onCloseAutoFocus={(e) => e.preventDefault()}>
            {onRenameStep && (
              <DropdownMenuItem className="min-h-11" onSelect={() => setNome(step.name ?? "")}>
                <Pencil className="mr-2 h-4 w-4" /> Renomear
              </DropdownMenuItem>
            )}
            {onToggleGoal && (
              <DropdownMenuItem className="min-h-11" onSelect={() => onToggleGoal(step.id)}>
                <Target className="mr-2 h-4 w-4" /> {step.isGoal ? "Desmarcar meta" : "Marcar como meta"}
              </DropdownMenuItem>
            )}
            {onInsertStepAfter && (
              <DropdownMenuItem className="min-h-11" onSelect={() => onInsertStepAfter(step.id)}>
                <Plus className="mr-2 h-4 w-4" /> Inserir etapa depois
              </DropdownMenuItem>
            )}
            {onDeleteStep && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="min-h-11 text-destructive focus:text-destructive" onSelect={() => onDeleteStep(step.id)}>
                  <Trash2 className="mr-2 h-4 w-4" /> Excluir etapa
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <ul className="space-y-1 border-t px-[13px] py-2">
        {blocos.length === 0 && <li className="text-[13px] text-[var(--aviso)]">Etapa vazia: adicione um bloco no editor.</li>}
        {blocos.slice(0, BLOCOS_A_VISTA).map((b) => {
          const def = porTipo.get(b.type);
          const Icone = def?.icon;
          return (
            <li key={b.id} className="flex items-center gap-2 text-[13px]">
              {Icone && <Icone className="h-4 w-4 shrink-0 text-muted-foreground" />}
              <span className="min-w-0 flex-1 truncate">{b.title || b.resultTitle || def?.label || b.type}</span>
              {b.showIf?.enabled && <span className="shrink-0 text-[11px] font-semibold text-[var(--aviso)]">condicional</span>}
            </li>
          );
        })}
        {escondidos > 0 && <li className="text-[11px] text-muted-foreground">e mais {escondidos}</li>}
      </ul>

      {(saltos.length > 0 || podeSaltar) && (
        <div className="space-y-2 border-t p-2">
          {saltos.map((s) => (
            <button
              key={s.chave}
              type="button"
              onClick={() => onAbrirSalto(s.origem)}
              className="flex min-h-11 w-full items-center gap-2 rounded-[10px] bg-[var(--aviso-suave)] px-[13px] py-1 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{s.condicao}</span>
                <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  {s.destino ? (
                    <>
                      <ArrowRight className="h-3 w-3 shrink-0" />
                      <span className="truncate">{s.destino.numero} · {s.destino.nome}</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3 w-3 shrink-0 text-destructive" />
                      <span className="text-destructive">destino removido</span>
                    </>
                  )}
                </span>
              </span>
              <Pencil className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          ))}
          {podeSaltar && (
            <Button variant="ghost" size="sm" className="w-full gap-2" onClick={onNovoSalto}>
              <Split className="h-4 w-4" /> Adicionar salto
            </Button>
          )}
        </div>
      )}
    </article>
  );
}
