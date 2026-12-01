import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowRightLeft, ChevronDown, Loader2, UserRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LossReasonDialog } from "./LossReasonDialog";
import { listStages, type Stage } from "../services/stageService";
import { listarMembrosDaEquipe, type MembroDaEquipe } from "../services/teamService";
import { atribuirEmLote, consultarEfeitos, moverEmLote } from "../services/loteService";
import type { LeadRow } from "../services/leadService";

const etapaDe = (l: LeadRow) => (l as { stage_id?: string | null }).stage_id ?? null;
const leads = (n: number) => (n === 1 ? "1 lead" : `${n} leads`);

/**
 * "Mover de etapa" e "Responsável" para os leads escolhidos. Usado na lista, no Pipeline e na fila.
 *
 * `aoConcluir` recebe os que falharam, para a tela deixá-los selecionados e a pessoa tentar de novo.
 */
export function AcoesEmLote({
  companyId,
  selecionados,
  aoConcluir,
}: {
  companyId: string;
  selecionados: LeadRow[];
  aoConcluir: (idsQueFalharam: string[]) => void;
}) {
  const qc = useQueryClient();
  const etapas = useQuery({ queryKey: ["stages", companyId], queryFn: () => listStages(companyId) });
  const equipe = useQuery({ queryKey: ["equipe", companyId], queryFn: () => listarMembrosDaEquipe(companyId) });
  const [destino, setDestino] = useState<Stage | null>(null);
  const [responsavel, setResponsavel] = useState<{ pessoa: MembroDaEquipe | null } | null>(null);
  const vazio = selecionados.length === 0;

  const atualizar = () => {
    for (const chave of ["leads", "fila", "tempo-de-resposta"]) void qc.invalidateQueries({ queryKey: [chave] });
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" className="gap-2" disabled={vazio || !etapas.data?.length}>
            <ArrowRightLeft className="h-4 w-4" /> Mover
            <ChevronDown className="h-3.5 w-3.5 opacity-70" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-[55dvh] w-60 overflow-y-auto">
          {(etapas.data ?? []).map((s) => (
            <DropdownMenuItem key={s.id} className="min-h-11 gap-2 md:min-h-0" onSelect={() => setDestino(s)}>
              <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color ?? undefined }} />
              {s.name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" className="gap-2" disabled={vazio || !equipe.data?.length}>
            <UserRound className="h-4 w-4" /> Responsável
            <ChevronDown className="h-3.5 w-3.5 opacity-70" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-[55dvh] w-60 overflow-y-auto">
          {(equipe.data ?? [])
            .filter((m) => m.papel !== "viewer")
            .map((m) => (
              <DropdownMenuItem key={m.userId} className="min-h-11 md:min-h-0" onSelect={() => setResponsavel({ pessoa: m })}>
                {m.nome}
              </DropdownMenuItem>
            ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="min-h-11 md:min-h-0" onSelect={() => setResponsavel({ pessoa: null })}>
            Sem responsável
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {destino && (
        <ConfirmarMudanca
          companyId={companyId}
          destino={destino}
          stages={etapas.data ?? []}
          selecionados={selecionados}
          aoFechar={() => setDestino(null)}
          aoTerminar={(falhas) => {
            setDestino(null);
            atualizar();
            aoConcluir(falhas);
          }}
        />
      )}

      {responsavel && (
        <ConfirmarResponsavel
          companyId={companyId}
          pessoa={responsavel.pessoa}
          selecionados={selecionados}
          aoFechar={() => setResponsavel(null)}
          aoTerminar={() => {
            setResponsavel(null);
            atualizar();
            aoConcluir([]);
          }}
        />
      )}
    </>
  );
}

function ConfirmarMudanca({
  companyId,
  destino,
  stages,
  selecionados,
  aoFechar,
  aoTerminar,
}: {
  companyId: string;
  destino: Stage;
  stages: Stage[];
  selecionados: LeadRow[];
  aoFechar: () => void;
  aoTerminar: (idsQueFalharam: string[]) => void;
}) {
  // Quem já está na etapa não é regravado: isso zeraria o "há quanto tempo está aqui".
  const [aMover] = useState(() => selecionados.filter((l) => etapaDe(l) !== destino.id));
  const jaEstao = selecionados.length - aMover.length;
  const [ciente, setCiente] = useState(false);
  const [perguntandoMotivo, setPerguntandoMotivo] = useState(false);
  const [feitos, setFeitos] = useState<number | null>(null);
  const emAndamento = useRef(false);
  const efeitos = useQuery({
    queryKey: ["efeitos-da-etapa", companyId, destino.id, aMover.length],
    queryFn: () => consultarEfeitos(companyId, destino, aMover.length),
    staleTime: 0,
    gcTime: 0,
  });

  // Fechar a aba no meio deixaria parte dos leads movida e parte não.
  useEffect(() => {
    if (feitos === null) return;
    const segurar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", segurar);
    return () => window.removeEventListener("beforeunload", segurar);
  }, [feitos]);

  const mover = async (lossReasonId?: string, lostNotes?: string | null) => {
    if (emAndamento.current) return;
    emAndamento.current = true;
    setFeitos(0);
    const r = await moverEmLote({ leads: aMover, destino, stages, lossReasonId, lostNotes, aoAndar: setFeitos });
    if (r.ok.length) toast.success(`${leads(r.ok.length)} em “${destino.name}”`);
    if (r.falhas.length) {
      toast.error(`${leads(r.falhas.length)} não ${r.falhas.length === 1 ? "foi movido" : "foram movidos"}`, {
        description: r.falhas[0].erro.message,
      });
    }
    aoTerminar(r.falhas.map((f) => f.item.id));
  };

  const movendo = feitos !== null;
  const falta = !efeitos.data || (efeitos.data.precisaDeCiencia && !ciente);

  if (perguntandoMotivo) {
    return (
      <LossReasonDialog
        companyId={companyId}
        leadName={leads(aMover.length)}
        open
        onCancel={aoFechar}
        onConfirm={(motivo, observacao) => {
          setPerguntandoMotivo(false);
          void mover(motivo, observacao);
        }}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && !movendo && aoFechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Mover {leads(aMover.length)} para “{destino.name}”</DialogTitle>
          <DialogDescription>
            {aMover.length === 0
              ? "Os leads escolhidos já estão nesta etapa."
              : jaEstao > 0
                ? `${leads(jaEstao)} já ${jaEstao === 1 ? "está" : "estão"} nesta etapa e não ${jaEstao === 1 ? "muda" : "mudam"}.`
                : "Entram no topo da etapa."}
          </DialogDescription>
        </DialogHeader>

        {aMover.length > 0 &&
          (efeitos.isError ? (
            <p role="alert" className="text-sm text-destructive">
              Não foi possível conferir o que essa mudança dispara. Tente de novo antes de mover.
            </p>
          ) : !efeitos.data ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Conferindo o que essa mudança dispara…
            </p>
          ) : efeitos.data.linhas.length > 0 ? (
            <div className="space-y-[13px] rounded-[13px] border border-[var(--aviso-borda)] bg-[var(--aviso-suave)] p-[13px]">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--aviso)]" />
                {efeitos.data.enviaMensagem ? "Pode enviar mensagem aos clientes" : "Dispara ações fora do funil"}
              </p>
              <ul className="list-disc space-y-1 pl-5 text-[13px]">
                {efeitos.data.linhas.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              <label className="flex min-h-11 items-center gap-[13px] text-sm font-medium">
                <Checkbox checked={ciente} onCheckedChange={(v) => setCiente(v === true)} disabled={movendo} />
                Entendi e quero disparar isso para {leads(aMover.length)}
              </label>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhuma automação, conversão ou webhook ligado a essa mudança.</p>
          ))}

        {movendo && (
          <div aria-live="polite" className="space-y-1">
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary transition-all" style={{ width: `${(feitos! / aMover.length) * 100}%` }} />
            </div>
            <p className="text-xs text-muted-foreground">Movendo {feitos} de {aMover.length}. Não feche esta tela.</p>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={aoFechar} disabled={movendo}>Cancelar</Button>
          <Button
            disabled={movendo || aMover.length === 0 || falta}
            onClick={() => (destino.kind === "lost" ? setPerguntandoMotivo(true) : void mover())}
          >
            {movendo && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {destino.kind === "lost" ? "Escolher o motivo" : `Mover ${leads(aMover.length)}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmarResponsavel({
  companyId,
  pessoa,
  selecionados,
  aoFechar,
  aoTerminar,
}: {
  companyId: string;
  pessoa: MembroDaEquipe | null;
  selecionados: LeadRow[];
  aoFechar: () => void;
  aoTerminar: () => void;
}) {
  const [gravando, setGravando] = useState(false);
  const alvo = pessoa?.userId ?? null;
  const [aMudar] = useState(() => selecionados.filter((l) => (l.assigned_to ?? null) !== alvo));
  const deOutros = aMudar.filter((l) => l.assigned_to).length;

  const confirmar = async () => {
    setGravando(true);
    try {
      const n = await atribuirEmLote({ leadIds: aMudar.map((l) => l.id), companyId, userId: alvo });
      toast.success(pessoa ? `${leads(n)} com ${pessoa.nome}` : `${leads(n)} sem responsável`);
      aoTerminar();
    } catch (e) {
      toast.error("Não foi possível trocar o responsável", { description: (e as Error).message });
      setGravando(false);
    }
  };

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && !gravando && aoFechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {pessoa ? `Passar ${leads(aMudar.length)} para ${pessoa.nome}` : `Tirar o responsável de ${leads(aMudar.length)}`}
          </DialogTitle>
          <DialogDescription>
            {aMudar.length === 0
              ? "Os leads escolhidos já estão assim."
              : pessoa && deOutros > 0
                ? `${leads(deOutros)} ${deOutros === 1 ? "tem" : "têm"} outro responsável hoje e ${deOutros === 1 ? "vai" : "vão"} trocar.`
                : "Muda só o responsável; a etapa continua a mesma."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={aoFechar} disabled={gravando}>Cancelar</Button>
          <Button onClick={() => void confirmar()} disabled={gravando || aMudar.length === 0}>
            {gravando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
