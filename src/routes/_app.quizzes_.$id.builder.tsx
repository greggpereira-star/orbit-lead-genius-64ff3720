import { createFileRoute, Link, useParams, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DragDropContext, Droppable, Draggable, type DropResult } from "@hello-pangea/dnd";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Copy,
  Eye,
  GripVertical,
  HelpCircle,
  LayoutGrid,
  Loader2,
  Monitor,
  MoreHorizontal,
  Palette,
  Pencil,
  Plus,
  Rocket,
  Save,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  TrendingUp,
  Trophy,
  UploadCloud,
  Users,
  Workflow,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/core/auth/hooks/useAuth";
import { quizService } from "@/modules/quiz/services/quizService";
import { useEditLock } from "@/modules/quiz/hooks/useEditLock";
import { reconciliarEtapas } from '@/modules/quiz/lib/reconciliarEtapas';
import { removerBlocosDoSchema } from '@/modules/quiz/lib/removerBlocos';
import { validarPublicacao } from "@/modules/quiz/lib/validarPublicacao";
import {
  calcularConversaoPorEtapa,
  CORES_DE_FAIXA,
  MINIMO_PARA_NOTA,
  type ConversaoDaEtapa,
} from "@/modules/quiz/lib/stepConversion";
import { EditLockBanner } from "@/modules/quiz/components/EditLockBanner";
import { QuizPreview } from "@/modules/quiz/components/QuizPreview";
import { QuizInspector } from "@/modules/quiz/components/QuizInspector";
import { BarraDoEditor } from "@/modules/quiz/components/BarraDoEditor";
import { useTelaEstreita } from "@/hooks/use-tela-estreita";
import { TutorialGuiado } from "@/modules/quiz/components/TutorialGuiado";
import { filtrarBlocos, normalizar } from "@/modules/quiz/lib/buscaDeBlocos";
import { resumirEtapa } from "@/modules/quiz/lib/trilhaDeEtapas";
import { useTutorial, PASSOS_DO_CONSTRUTOR } from "@/modules/quiz/hooks/useTutorial";
import { AccessRulesDialog } from "@/modules/quiz/components/AccessRulesDialog";
import { QuizSettingsDialog } from "@/modules/quiz/components/QuizSettingsDialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  BLOCK_LIBRARY,
  BLOCK_CATEGORY_LABELS,
  type BlockCategory,
} from "@/modules/quiz/blocks-library";
import { STEP_TEMPLATES } from "@/modules/quiz/step-templates";
import { DEFAULT_DESIGN } from "@/modules/quiz/design-presets";
import { getSteps } from "@/modules/quiz/lib/steps";
import type { QuizBlock, QuizFunnel, QuizSchema, QuizStep } from "@/modules/quiz/types";

const CATEGORY_ORDER: BlockCategory[] = [
  "basico",
  "captura",
  "conteudo",
  "interacao",
  "oferta",
  "gamificacao",
  "midia",
  "prova",
  "resultado",
  "layout",
  "livre",
];

export const Route = createFileRoute("/_app/quizzes_/$id/builder")({
  component: QuizBuilderPage,
});

function QuizBuilderPage() {
  const { id } = useParams({ from: "/_app/quizzes_/$id/builder" });
  const { company, user } = useAuth();
  const navigate = useNavigate();

  const [quiz, setQuiz] = useState<QuizFunnel | null>(null);
  const [schema, setSchema] = useState<QuizSchema>({
    blocks: [],
    design: DEFAULT_DESIGN,
    results: [],
  });
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [abaEsquerda, setAbaEsquerda] = useState<"blocos" | "modelos" | "etapas">("blocos");
  /** Etapa sendo renomeada na lista lateral, e o texto em edição. */
  const [renomeando, setRenomeando] = useState<string | null>(null);
  const [rascunhoDoNome, setRascunhoDoNome] = useState("");
  const [buscaDeBloco, setBuscaDeBloco] = useState("");
  /** Etapa escolhida na barra lateral como destino dos próximos componentes. */
  const [activeStepId, setActiveStepId] = useState<string | null>(null);
  const [device, setDevice] = useState<"mobile" | "tablet" | "desktop">("desktop");
  const [loading, setLoading] = useState(true);
  const tutorial = useTutorial(!loading);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [accessRulesOpen, setAccessRulesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<"blocks" | "steps" | "inspector" | null>(null);
  const celular = useTelaEstreita();
  const [isDesktop, setIsDesktop] = useState(true);
  const [autosave, setAutosave] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [expandedSteps, setExpandedSteps] = useState<Set<string>>(new Set());
  /* Rascunho e ar são coisas diferentes: salvar acumula versão, publicar troca
     a que o visitante vê. Guardar os dois ids é o que permite dizer "você tem
     alteração que ainda não está no ar". */
  const [publishedVersionId, setPublishedVersionId] = useState<string | null>(null);
  const [latestVersionId, setLatestVersionId] = useState<string | null>(null);

  /* Posse da edição. Duas abas no mesmo quiz se sobrescreviam em silêncio: cada
     uma tem o seu `schema` em memória e o autosave grava o estado INTEIRO, então
     quem salvasse por último apagava o trabalho do outro sem aviso nenhum. */
  const trava = useEditLock(id, user?.name || user?.email || undefined, true, user?.id);

  /* Conversão medida por etapa, dos últimos 30 dias. Carrega uma vez: é leitura
     de análise, não precisa acompanhar cada tecla digitada no construtor. */
  const [eventosDeEtapa, setEventosDeEtapa] = useState<
    { block_id: string | null; session_id: string | null }[]
  >([]);
  useEffect(() => {
    let vivo = true;
    quizService
      .getStepViewEvents(id, 30)
      .then((e) => {
        if (vivo) setEventosDeEtapa(e);
      })
      // Sem a leitura, as etapas ficam sem selo de conversão; montar o quiz não depende dele.
      .catch((e) => console.warn("Falha ao ler eventos de etapa", e));
    return () => {
      vivo = false;
    };
  }, [id]);

  useEffect(() => {
    const mql = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setIsDesktop(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [q, s, pub] = await Promise.all([
          quizService.getById(id),
          quizService.getLatestSchema(id),
          quizService.getPublishState(id),
        ]);
        if (!mounted) return;
        setQuiz(q);
        /* `keepEmpty` TAMBÉM na carga. Sem ele, abrir o construtor já podava
           as etapas sem bloco do schema em memória, e a primeira edição salvava
           a lista podada: criar as etapas, recarregar a página e encontrá-las
           sumidas. O resto do arquivo usa `applySteps`, que preserva — era só
           esta porta de entrada que descartava. */
        setSchema({ ...s, steps: getSteps(s, { keepEmpty: true }) });
        setPublishedVersionId(pub.publishedVersionId);
        setLatestVersionId(pub.latestVersionId);
      } catch (e) {
        console.error("Erro ao carregar quiz", e);
        toast.error("Não foi possível carregar este quiz agora. Tente recarregar a página.");
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [id]);

  // `keepEmpty`: no builder uma etapa recém-criada vive vazia até ganhar o
  // primeiro componente. Preview e player continuam podando as vazias.
  const steps = useMemo(() => getSteps(schema, { keepEmpty: true }), [schema]);

  const conversaoPorEtapa = useMemo(() => {
    const lista = calcularConversaoPorEtapa(steps, eventosDeEtapa);
    return new Map(lista.map((c) => [c.stepId, c]));
  }, [steps, eventosDeEtapa]);

  /**
   * Etapa onde o próximo bloco vai cair.
   *
   * Era isto que faltava: sem um "onde estou montando", clicar na paleta só
   * podia criar etapa nova — e era exatamente esse o defeito relatado. A etapa
   * escolhida na barra manda; sem escolha, vale a etapa do componente
   * selecionado; sem nada, a primeira.
   *
   * A primeira, e não a última, porque esta mesma etapa é a que o canvas
   * mostra: ao abrir o builder você vê a tela de abertura do quiz, e o bloco
   * cai onde você está olhando. Um destino diferente do que está na tela seria
   * a mesma classe de confusão que este trabalho veio corrigir.
   */
  const targetStep = useMemo(() => {
    const byPick = activeStepId ? steps.find((s) => s.id === activeStepId) : undefined;
    if (byPick) return byPick;
    const byBlock = activeBlockId
      ? steps.find((s) => s.blockIds.includes(activeBlockId))
      : undefined;
    if (byBlock) return byBlock;
    return steps[0] ?? null;
  }, [steps, activeStepId, activeBlockId]);

  const targetStepIndex = targetStep ? steps.findIndex((s) => s.id === targetStep.id) : -1;

  const activeBlock = useMemo(
    () => schema.blocks.find((b) => b.id === activeBlockId) ?? null,
    [schema.blocks, activeBlockId],
  );

  const updateSchema = (updater: (prev: QuizSchema) => QuizSchema) => {
    setSchema((prev) => updater(prev));
    setDirty(true);
  };

  // Mantém schema.blocks sempre sincronizado com a ordem "achatada" de schema.steps —
  // steps é a fonte de verdade de agrupamento/ordem; blocks guarda o conteúdo de cada bloco.
  // IMPORTANTE: nunca descarta um bloco que exista em prev.blocks mas não esteja em
  // newSteps (isso já causou perda silenciosa do bloco no canvas). Qualquer bloco que
  // sobrar é reanexado como sua própria etapa no final — o dado nunca some.
  const applySteps = (buildSteps: (prev: QuizSchema) => QuizStep[]) => {
    updateSchema((prev) => reconciliarEtapas(prev, buildSteps(prev)));
  };

  // Insere uma ETAPA inteira pré-montada (vários blocos agrupados numa tela só).
  const addStepTemplate = (templateId: string) => {
    const template = STEP_TEMPLATES.find((t) => t.id === templateId);
    if (!template) return;
    const newBlocks: QuizBlock[] = template
      .create()
      .map((b) => ({ id: crypto.randomUUID(), ...b }));
    updateSchema((prev) => ({
      ...prev,
      blocks: [...prev.blocks, ...newBlocks],
      steps: [
        ...(prev.steps ?? []),
        { id: `step-${newBlocks[0].id}`, blockIds: newBlocks.map((b) => b.id) },
      ],
    }));
    setActiveBlockId(newBlocks[0].id);
    setMobilePanel("inspector");
    toast.success(`Etapa "${template.name}" adicionada`);
  };

  /**
   * Cria uma etapa vazia e passa a montá-la.
   *
   * Etapa nova só nasce por ação explícita. Antes ela nascia sozinha a cada
   * bloco adicionado, e por isso nenhuma etapa passava de um componente.
   */
  /**
   * Grava o nome da etapa.
   *
   * Nome em branco volta a `undefined`, e não vira string vazia: é
   * `step.name` ausente que faz a trilha, a lista e o seletor de salto caírem
   * no "Etapa N", e uma string vazia gravada passaria por "tem nome".
   *
   * Usa `applySteps`, que preserva etapa sem bloco. O fluxograma tinha o
   * mesmo rename lendo as etapas sem essa guarda e podava as vazias; já foi
   * corrigido, e o teste `etapaVaziaSobrevive` agora cobre os dois arquivos.
   */
  const confirmarNome = (stepId: string) => {
    const nome = rascunhoDoNome.trim();
    applySteps((prev) =>
      getSteps(prev, { keepEmpty: true }).map((s) =>
        s.id === stepId ? { ...s, name: nome || undefined } : s,
      ),
    );
    setRenomeando(null);
  };

  const addStep = () => {
    const newStep: QuizStep = { id: `step-${crypto.randomUUID()}`, blockIds: [] };
    updateSchema((prev) => ({
      ...prev,
      steps: [...getSteps(prev, { keepEmpty: true }), newStep],
    }));
    setActiveStepId(newStep.id);
    setActiveBlockId(null);
    setExpandedSteps((prev) => new Set(prev).add(newStep.id));
    toast.success("Etapa criada — agora escolha os componentes dela");
  };

  const addBlock = (defIndex: number) => {
    const def = BLOCK_LIBRARY[defIndex];
    const newBlock: QuizBlock = { id: crypto.randomUUID(), ...def.create() };
    // Guarda só o ID da etapa alvo, não o objeto: cliques em sucessão rápida no
    // mesmo lote de eventos compartilham este closure, e o ID continua válido
    // enquanto o objeto memoizado já estaria velho.
    const targetId = targetStep?.id ?? null;
    const anchorId = activeBlockId;

    updateSchema((prev) => {
      const prevSteps = getSteps(prev, { keepEmpty: true });
      const target = targetId ? prevSteps.find((s) => s.id === targetId) : undefined;

      // Sem etapa alvo (quiz vazio, ou a etapa sumiu) o bloco inaugura a primeira.
      if (!target) {
        return {
          ...prev,
          blocks: [...prev.blocks, newBlock],
          steps: [...prevSteps, { id: `step-${newBlock.id}`, blockIds: [newBlock.id] }],
        };
      }

      const nextSteps = prevSteps.map((s) => {
        if (s.id !== target.id) return s;
        // Entra logo abaixo do componente selecionado, quando ele é desta etapa —
        // é onde a pessoa está olhando. Senão, no fim da etapa.
        const at = anchorId ? s.blockIds.indexOf(anchorId) : -1;
        const ids = Array.from(s.blockIds);
        ids.splice(at >= 0 ? at + 1 : ids.length, 0, newBlock.id);
        return { ...s, blockIds: ids };
      });
      return { ...prev, blocks: [...prev.blocks, newBlock], steps: nextSteps };
    });

    setActiveBlockId(newBlock.id);
    if (targetId) {
      setActiveStepId(targetId);
      setExpandedSteps((prev) => new Set(prev).add(targetId));
    }
    setMobilePanel("inspector");
  };

  /**
   * Duplica a etapa inteira, com os componentes e os filhos de Container.
   *
   * Todo id é trocado, inclusive dentro de `childBlockIds`: reaproveitar um id
   * faria as duas cópias virarem o mesmo bloco, e editar uma mudaria a outra.
   * Os saltos (`jumpToBlockId`) da cópia são limpos, porque apontariam para o
   * destino da original e criariam um desvio que o usuário não pediu.
   */
  const duplicateStep = (stepId: string) => {
    const step = steps.find((s) => s.id === stepId);
    if (!step) return;
    const novoPorAntigo = new Map<string, string>();
    const idsDaEtapa = step.blockIds.flatMap((bid) => {
      const b = schema.blocks.find((x) => x.id === bid);
      return [bid, ...(b?.childBlockIds ?? [])];
    });
    idsDaEtapa.forEach((bid) => novoPorAntigo.set(bid, crypto.randomUUID()));

    const copias: QuizBlock[] = idsDaEtapa
      .map((bid) => schema.blocks.find((b) => b.id === bid))
      .filter((b): b is QuizBlock => !!b)
      .map((b) => ({
        ...b,
        id: novoPorAntigo.get(b.id)!,
        childBlockIds: b.childBlockIds?.map((c) => novoPorAntigo.get(c) ?? c),
        options: b.options?.map((o) => ({
          ...o,
          id: crypto.randomUUID(),
          jumpToBlockId: undefined,
        })),
        logicRules: undefined,
      }));

    const novaEtapa: QuizStep = {
      ...step,
      id: `step-${crypto.randomUUID()}`,
      name: step.name ? `${step.name} (cópia)` : undefined,
      // A cópia não herda "é meta": duas metas iguais quebrariam a leitura do
      // fluxograma e a contagem de conversão.
      isGoal: false,
      blockIds: step.blockIds.map((bid) => novoPorAntigo.get(bid)!),
    };

    const indice = steps.findIndex((s) => s.id === stepId);
    updateSchema((prev) => {
      const prevSteps = getSteps(prev, { keepEmpty: true });
      const next = Array.from(prevSteps);
      next.splice(indice + 1, 0, novaEtapa);
      return { ...prev, blocks: [...prev.blocks, ...copias], steps: next };
    });
    setActiveStepId(novaEtapa.id);
    setExpandedSteps((prev) => new Set(prev).add(novaEtapa.id));
    toast.success("Etapa duplicada");
  };

  /** Exclui a etapa inteira: a tela e todos os componentes dela. */
  const deleteStep = (stepId: string) => {
    const step = steps.find((s) => s.id === stepId);
    if (!step) return;
    const childIds = step.blockIds.flatMap(
      (bid) => schema.blocks.find((b) => b.id === bid)?.childBlockIds ?? [],
    );
    const idsToRemove = new Set([...step.blockIds, ...childIds]);
    const posicaoDaEtapa = steps.findIndex((s) => s.id === stepId);
    const blocosRemovidos = schema.blocks.filter((b) => idsToRemove.has(b.id));
    updateSchema((prev) => removerBlocosDoSchema(prev, idsToRemove, { removerEtapaId: stepId }));
    if (activeBlockId && idsToRemove.has(activeBlockId)) setActiveBlockId(null);
    if (activeStepId === stepId) setActiveStepId(null);
    toast(`Etapa excluída`, {
      description:
        idsToRemove.size === 1
          ? "1 componente removido"
          : `${idsToRemove.size} componentes removidos`,
      action: {
        label: "Desfazer",
        onClick: () =>
          updateSchema((prev) => {
            const base = getSteps(prev, { keepEmpty: true });
            const restaurada = [...base];
            restaurada.splice(Math.min(Math.max(posicaoDaEtapa, 0), restaurada.length), 0, step);
            return { ...prev, blocks: [...prev.blocks, ...blocosRemovidos], steps: restaurada };
          }),
      },
    });
  };

  /* Mover por botão, para o toque: troca o bloco escolhido com o vizinho DENTRO da etapa. */
  const etapaDoBloco = activeBlockId ? steps.find((s) => s.blockIds.includes(activeBlockId)) : undefined;
  const posicaoDoBloco = etapaDoBloco && activeBlockId ? etapaDoBloco.blockIds.indexOf(activeBlockId) : -1;
  const moverBloco = (delta: -1 | 1) => {
    if (!etapaDoBloco) return;
    const etapaId = etapaDoBloco.id;
    applySteps((prev) =>
      getSteps(prev, { keepEmpty: true }).map((s) => {
        if (s.id !== etapaId) return s;
        const ids = Array.from(s.blockIds);
        const de = ids.indexOf(activeBlockId!);
        const para = de + delta;
        if (de < 0 || para < 0 || para >= ids.length) return s;
        [ids[de], ids[para]] = [ids[para], ids[de]];
        return { ...s, blockIds: ids };
      }),
    );
  };

  const patchBlock = (patch: Partial<QuizBlock>) => {
    if (!activeBlockId) return;
    updateSchema((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => (b.id === activeBlockId ? { ...b, ...patch } : b)),
    }));
  };

  const deleteBlock = (blockId?: string) => {
    const target = blockId ?? activeBlockId;
    if (!target) return;
    const index = schema.blocks.findIndex((b) => b.id === target);
    const removed = schema.blocks[index];
    if (!removed) return;
    /* Para desfazer é preciso saber não só QUAL etapa, mas em que POSIÇÃO
       dentro dela — e o id da etapa, porque o índice pode ter mudado. */
    const etapaDeOrigem = steps.find((s) => s.blockIds.includes(target));
    const posicaoNaEtapa = etapaDeOrigem ? etapaDeOrigem.blockIds.indexOf(target) : -1;
    // Excluir um Container leva seus filhos junto (como excluir uma pasta) — o
    // Desfazer restaura os dois, já que `removed.childBlockIds` continua intacto.
    const cascadeIds = removed.type === "container" ? (removed.childBlockIds ?? []) : [];
    const removedCascade = cascadeIds
      .map((id) => schema.blocks.find((b) => b.id === id))
      .filter((b): b is QuizBlock => !!b);
    const idsToRemove = new Set([target, ...cascadeIds]);
    // Limpa também saltos, regras e condições que apontavam para o que saiu.
    updateSchema((prev) => removerBlocosDoSchema(prev, idsToRemove));
    if (target === activeBlockId) setActiveBlockId(null);
    toast(
      cascadeIds.length > 0
        ? `Container e ${cascadeIds.length} componente(s) excluídos`
        : "Bloco excluído",
      {
        description: removed.title || removed.resultTitle || removed.type,
        action: {
          label: "Desfazer",
          onClick: () => {
            updateSchema((prev) => {
              const nextBlocks = Array.from(prev.blocks);
              nextBlocks.splice(index, 0, removed, ...removedCascade);

              /* Devolve o bloco À ETAPA DE ONDE SAIU, na posição em que estava.
               Antes ele voltava como uma etapa NOVA: desfazer a exclusão de um
               componente de uma tela com três partia a tela em duas, e o
               `getSteps` sem `keepEmpty` ainda apagava as etapas vazias que
               existiam. Desfazer precisa devolver o estado anterior, não um
               parecido. */
              const base = getSteps(prev, { keepEmpty: true });
              const alvo = etapaDeOrigem ? base.findIndex((s) => s.id === etapaDeOrigem.id) : -1;

              if (alvo >= 0) {
                const restoredSteps = base.map((s, i) => {
                  if (i !== alvo) return s;
                  const ids = Array.from(s.blockIds);
                  ids.splice(
                    posicaoNaEtapa >= 0 ? Math.min(posicaoNaEtapa, ids.length) : ids.length,
                    0,
                    removed.id,
                  );
                  return { ...s, blockIds: ids };
                });
                return { ...prev, blocks: nextBlocks, steps: restoredSteps };
              }

              // A etapa de origem sumiu junto (foi excluída inteira): recria uma
              // para o bloco não ficar órfão.
              return {
                ...prev,
                blocks: nextBlocks,
                steps: [...base, { id: `step-${removed.id}`, blockIds: [removed.id] }],
              };
            });
            setActiveBlockId(removed.id);
          },
        },
      },
    );
  };

  // Move um bloco existente (de qualquer etapa) pra dentro de um Container — tira
  // do blockIds da etapa de origem e acrescenta ao childBlockIds do Container.
  const moveBlockIntoContainer = (blockId: string, containerId: string) => {
    updateSchema((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) =>
        b.id === containerId ? { ...b, childBlockIds: [...(b.childBlockIds ?? []), blockId] } : b,
      ),
      steps: getSteps(prev, { keepEmpty: true }).map((s) =>
        s.blockIds.includes(blockId)
          ? { ...s, blockIds: s.blockIds.filter((id) => id !== blockId) }
          : s,
      ),
    }));
  };

  // Tira um bloco de dentro de um Container e devolve pra ele sua própria etapa,
  // logo depois da etapa do Container (sem excluir o bloco).
  const removeChildFromContainer = (blockId: string, containerId: string) => {
    updateSchema((prev) => {
      /* `getSteps(prev, { keepEmpty: true })`, e não `prev.steps ?? []`. Era o
         único ponto do arquivo que lia a lista crua: num quiz antigo, gravado
         antes de `steps` existir, o `?? []` virava lista vazia e tirar um bloco
         de dentro de um Container colapsava o quiz inteiro numa etapa só.
         O índice também é calculado AQUI dentro, sobre a lista que vai ser
         alterada — o de fora vinha de um `useMemo` que podia estar velho. */
      const base = getSteps(prev, { keepEmpty: true });
      const indiceDoContainer = base.findIndex((s) => s.blockIds.includes(containerId));
      const nova = { id: `step-${blockId}`, blockIds: [blockId] };
      const steps =
        indiceDoContainer >= 0
          ? [...base.slice(0, indiceDoContainer + 1), nova, ...base.slice(indiceDoContainer + 1)]
          : [...base, nova];
      return {
        ...prev,
        blocks: prev.blocks.map((b) =>
          b.id === containerId
            ? { ...b, childBlockIds: (b.childBlockIds ?? []).filter((id) => id !== blockId) }
            : b,
        ),
        steps,
      };
    });
  };

  const reorderContainerChildren = (containerId: string, fromIndex: number, toIndex: number) => {
    updateSchema((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => {
        if (b.id !== containerId) return b;
        const next = Array.from(b.childBlockIds ?? []);
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);
        return { ...b, childBlockIds: next };
      }),
    }));
  };

  // Cria um bloco novo já direto como filho de um Container (não vira etapa própria).
  const addChildToContainer = (containerId: string, defIndex: number) => {
    const def = BLOCK_LIBRARY[defIndex];
    const newBlock: QuizBlock = { id: crypto.randomUUID(), ...def.create() };
    updateSchema((prev) => ({
      ...prev,
      blocks: [
        ...prev.blocks.map((b) =>
          b.id === containerId
            ? { ...b, childBlockIds: [...(b.childBlockIds ?? []), newBlock.id] }
            : b,
        ),
        newBlock,
      ],
    }));
  };

  const toggleStepExpanded = (stepId: string) => {
    setExpandedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(stepId)) next.delete(stepId);
      else next.add(stepId);
      return next;
    });
  };

  const handleDragEnd = (rawResult: DropResult) => {
    /* O canvas usa `canvas-step-<id>` e o painel usa `step-<id>` pra MESMA
       etapa. Normalizar aqui faz soltar no canvas e soltar no painel caírem
       nas mesmas regras — antes o canvas não batia com nenhum ramo e arrastar
       lá dentro simplesmente não fazia nada. */
    const unprefix = (dropId: string) =>
      dropId.startsWith("canvas-step-") ? dropId.slice("canvas-".length) : dropId;
    const result: DropResult = {
      ...rawResult,
      source: { ...rawResult.source, droppableId: unprefix(rawResult.source.droppableId) },
      destination: rawResult.destination
        ? { ...rawResult.destination, droppableId: unprefix(rawResult.destination.droppableId) }
        : rawResult.destination,
    };
    const { destination, source, draggableId } = result;
    if (!destination) return;
    if (destination.droppableId === "palette") return;

    if (source.droppableId === "palette") {
      /* O identificador arrastado é o do ITEM DE PALETA, não o tipo: "Sim / Não"
         e "Número" são atalhos que produzem `single-choice` e `short-text` já
         configurados, e dois itens dividem o mesmo tipo. Procurar por tipo aqui
         traria sempre o genérico, e arrastar o atalho entregaria o bloco
         errado — sem erro nenhum na tela. */
      const idDaPaleta = draggableId.replace("palette-", "");
      const defIndex = BLOCK_LIBRARY.findIndex((d) => (d.id ?? d.type) === idDaPaleta);
      if (defIndex === -1) return;
      const def = BLOCK_LIBRARY[defIndex];
      const newBlock: QuizBlock = { id: crypto.randomUUID(), ...def.create() };

      if (destination.droppableId.startsWith("step-")) {
        // Soltou dentro de uma etapa já expandida — só adiciona o componente a ela,
        // não cria uma etapa nova (pedido explícito: nova etapa só nasce por ação clara).
        const targetStepId = destination.droppableId.slice("step-".length);
        updateSchema((prev) => {
          const prevSteps = getSteps(prev, { keepEmpty: true });
          const nextSteps = prevSteps.map((s) =>
            s.id === targetStepId
              ? {
                  ...s,
                  blockIds: [
                    ...s.blockIds.slice(0, destination.index),
                    newBlock.id,
                    ...s.blockIds.slice(destination.index),
                  ],
                }
              : s,
          );
          return { ...prev, blocks: [...prev.blocks, newBlock], steps: nextSteps };
        });
      } else {
        // Soltou na lista de etapas (fora de uma expandida) — cria etapa nova.
        updateSchema((prev) => {
          const nextSteps = Array.from(getSteps(prev, { keepEmpty: true }));
          nextSteps.splice(destination.index, 0, {
            id: `step-${newBlock.id}`,
            blockIds: [newBlock.id],
          });
          return { ...prev, blocks: [...prev.blocks, newBlock], steps: nextSteps };
        });
      }
      setActiveBlockId(newBlock.id);
      setMobilePanel("inspector");
      return;
    }

    // Reordena as opções de uma pergunta (o painel vive dentro deste contexto).
    if (source.droppableId.startsWith("options-")) {
      if (destination.droppableId !== source.droppableId) return;
      if (source.index === destination.index) return;
      const targetId = activeBlockId;
      if (!targetId) return;
      updateSchema((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) => {
          if (b.id !== targetId) return b;
          const opts = Array.from(b.options ?? []);
          const [moved] = opts.splice(source.index, 1);
          if (moved) opts.splice(destination.index, 0, moved);
          return { ...b, options: opts };
        }),
      }));
      return;
    }

    if (source.droppableId === "steps") {
      // Reordena etapas inteiras.
      if (source.index === destination.index) return;
      applySteps((prev) => {
        const nextSteps = Array.from(getSteps(prev, { keepEmpty: true }));
        const [moved] = nextSteps.splice(source.index, 1);
        if (moved) nextSteps.splice(destination.index, 0, moved);
        return nextSteps;
      });
      return;
    }

    if (source.droppableId.startsWith("step-")) {
      const sourceStepId = source.droppableId.slice("step-".length);
      const destStepId = destination.droppableId.startsWith("step-")
        ? destination.droppableId.slice("step-".length)
        : null;
      if (!destStepId) return; // não suportado: soltar um componente já existente fora de qualquer etapa

      if (sourceStepId === destStepId) {
        if (source.index === destination.index) return;
        applySteps((prev) =>
          getSteps(prev, { keepEmpty: true }).map((s) => {
            if (s.id !== sourceStepId) return s;
            const ids = Array.from(s.blockIds);
            const [moved] = ids.splice(source.index, 1);
            if (moved) ids.splice(destination.index, 0, moved);
            return { ...s, blockIds: ids };
          }),
        );
        return;
      }

      // Move o componente de uma etapa pra outra; remove a etapa de origem se ficar vazia.
      const movedId = draggableId;
      applySteps((prev) => {
        // A etapa de origem fica mesmo se esvaziar: tirar o último componente
        // dela não é o mesmo que dizer "quero apagar esta tela".
        const withoutMoved = getSteps(prev, { keepEmpty: true }).map((s) =>
          s.id === sourceStepId
            ? { ...s, blockIds: s.blockIds.filter((bid) => bid !== movedId) }
            : s,
        );
        return withoutMoved.map((s) => {
          if (s.id !== destStepId) return s;
          const ids = Array.from(s.blockIds);
          ids.splice(destination.index, 0, movedId);
          return { ...s, blockIds: ids };
        });
      });
    }
  };

  /** Devolve o id da versão gravada — quem publica precisa publicar ESTA. */
  const handleSave = async (opts?: { silent?: boolean }): Promise<string | null> => {
    if (!company?.id || !user?.id) return null;
    /* A guarda fica aqui, e não só no autosave, porque Salvar e Publicar também
       gravam o schema inteiro: barrar só o automático deixaria a porta aberta
       justamente para a gravação deliberada, que é a pior de perder. */
    if (!trava.souDono) {
      if (!opts?.silent) {
        toast.error("A edição deste quiz está com outra aba. Peça o controle para poder salvar.");
      }
      return null;
    }
    setSaving(true);
    try {
      const versionId = await quizService.saveSchema({
        quizId: id,
        companyId: company.id,
        userId: user.id,
        schema,
      });
      setLatestVersionId(versionId);
      if (!opts?.silent) {
        toast.success(
          quiz?.status === "published"
            ? "Rascunho salvo — publique para o link público mudar"
            : "Alterações salvas",
        );
      }
      setDirty(false);
      setSaveError(false);
      setLastSavedAt(new Date());
      return versionId;
    } catch (e) {
      console.error("Erro ao salvar quiz", e);
      // Mesmo num autosave silencioso, uma FALHA nunca pode passar despercebida —
      // senão o usuário acha que está tudo salvo e perde trabalho. Marca o estado de
      // erro (o indicador fica vermelho) e avisa uma vez por falha.
      setSaveError(true);
      toast.error(
        "Não foi possível salvar. Suas alterações ainda estão só nesta aba — tente salvar de novo.",
      );
      return null;
    } finally {
      setSaving(false);
    }
  };

  // Salvamento automático: evita que o Preview e o link público fiquem desatualizados
  // em relação ao que está sendo editado (padrão já validado por concorrentes).
  /* `tentativa` existe só para o efeito poder rodar DE NOVO sem que nada mais
     mude. Antes, uma falha deixava `dirty` em true e as dependências idênticas:
     o efeito não reexecutava, e sem uma nova edição o trabalho ficava só nesta
     aba, com o indicador vermelho e nenhuma nova tentativa. */
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!autosave || !dirty || loading || !trava.souDono) return;
    // Recuo: 1,5s na primeira, depois 3s, 6s, 12s… até 1 min.
    const espera = tentativa === 0 ? 1500 : Math.min(1500 * 2 ** tentativa, 60_000);
    const timer = setTimeout(async () => {
      const ok = await handleSave({ silent: true });
      setTentativa((n) => (ok ? 0 : n + 1));
    }, espera);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schema, dirty, autosave, loading, trava.souDono, tentativa]);

  /* Delete/Backspace exclui o bloco selecionado — o atalho que quem monta uma
     tela espera. Não age enquanto a pessoa digita (campo, área de texto, editor
     rico) nem com diálogo aberto, e o "Desfazer" do aviso cobre o engano. */
  const excluirPeloTeclado = useRef<() => void>(() => {});
  excluirPeloTeclado.current = () => {
    if (activeBlockId) deleteBlock();
  };
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest("input, textarea, select, [contenteditable], [role='dialog']")) return;
      e.preventDefault();
      excluirPeloTeclado.current();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, []);

  /* Fechar a aba com alteração pendente não pode ser silencioso. Com o
     autosave desligado não existe rede de proteção nenhuma; com ele ligado,
     ainda há a janela de 1,5s em que o trabalho só existe nesta aba. */
  useEffect(() => {
    if (!dirty) return;
    const avisar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [dirty]);

  /* Só um quiz publicado pode ter "alteração fora do ar": num rascunho, tudo
     ainda está por publicar e o aviso não significaria nada. `dirty` entra
     porque edição não salva também é mudança que o visitante não vê. */
  const hasUnpublishedChanges =
    quiz?.status === "published" &&
    (dirty || (!!latestVersionId && latestVersionId !== publishedVersionId));

  /**
   * Checa o quiz antes de ir ao ar.
   *
   * Vale para publicar E para republicar alterações: um quiz que já está no ar
   * pode perder o bloco de captura numa edição, e aí a falha nasce de novo.
   * Devolve `true` quando pode seguir.
   */
  const passouNaChecagem = (): boolean => {
    const tiers =
      (quiz?.settings?.score_tiers as import("@/modules/quiz/types").ScoreTier[] | undefined) ?? [];
    const achados = validarPublicacao(schema, tiers);
    const bloqueios = achados.filter((a) => a.nivel === "bloqueia");
    const avisos = achados.filter((a) => a.nivel === "avisa");

    if (bloqueios.length) {
      toast.error("Este quiz ainda não pode ir ao ar", {
        description: bloqueios.map((b) => `• ${b.mensagem}`).join("\n"),
        duration: 12000,
      });
      return false;
    }
    if (avisos.length) {
      // Aviso não barra: faixa sem mensagem ou quiz sem tela de resultado são
      // escolhas legítimas, só raramente intencionais.
      toast.warning("Publicado, mas vale conferir", {
        description: avisos.map((a) => `• ${a.mensagem}`).join("\n"),
        duration: 10000,
      });
    }
    return true;
  };

  /** Leva o rascunho atual para o ar, sem mexer no status do quiz. */
  const handlePublishChanges = async () => {
    if (!quiz) return;
    if (!passouNaChecagem()) return;
    setPublishing(true);
    try {
      // Publica exatamente a versão que acabou de ser gravada. Reler "a última
      // versão" dentro do publish deixava o autosave se meter no meio e o
      // ponteiro do funil apontar pra uma versão diferente da marcada.
      const target = dirty ? await handleSave({ silent: true }) : latestVersionId;
      // Salvamento que não gravou (falha ou aba sem a trava) NÃO pode seguir para a
      // publicação: ela levaria ao ar a versão antiga dizendo que é a nova.
      if (dirty && !target) throw new Error("O rascunho não foi salvo");
      await quizService.publish(id, target ?? undefined);
      const pub = await quizService.getPublishState(id);
      setPublishedVersionId(pub.publishedVersionId);
      setLatestVersionId(pub.latestVersionId);
      toast.success("Alterações publicadas — o link público já mostra a versão nova.");
    } catch (e) {
      console.error("Erro ao publicar alterações", e);
      toast.error("Não foi possível publicar agora. Seu rascunho está salvo.");
    } finally {
      setPublishing(false);
    }
  };

  const handleTogglePublish = async () => {
    if (!quiz) return;
    if (
      quiz.status === "published" &&
      !window.confirm("Despublicar este quiz? O link público deixará de funcionar imediatamente.")
    ) {
      return;
    }
    // A checagem só vale para PUBLICAR. Despublicar um quiz quebrado é
    // justamente o que se quer poder fazer.
    if (quiz.status !== "published" && !passouNaChecagem()) return;
    setPublishing(true);
    try {
      const target = dirty ? await handleSave({ silent: true }) : latestVersionId;
      // Salvamento que não gravou (falha ou aba sem a trava) NÃO pode seguir para a
      // publicação: ela levaria ao ar a versão antiga dizendo que é a nova.
      if (dirty && !target) throw new Error("O rascunho não foi salvo");
      if (quiz.status === "published") {
        await quizService.unpublish(id);
        toast.success("Quiz despublicado — o link público deixou de funcionar.");
      } else {
        await quizService.publish(id, target ?? undefined);
        toast.success("Quiz publicado! O link público já está no ar.");
      }
      const [fresh, pub] = await Promise.all([
        quizService.getById(id),
        quizService.getPublishState(id),
      ]);
      setQuiz(fresh);
      setPublishedVersionId(pub.publishedVersionId);
      setLatestVersionId(pub.latestVersionId);
    } catch (e) {
      console.error("Erro ao publicar/despublicar quiz", e);
      toast.error("Não foi possível atualizar a publicação agora.");
    } finally {
      setPublishing(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  /* O índice da paleta é atribuído ANTES do filtro e preservado depois.
     Ele é a posição do item no `Droppable` da paleta, e o arrastar resolve o
     bloco por essa posição: renumerar depois de filtrar faria "Vídeo" soltar
     um "Alerta" na tela. */
  const groupedBlocks = (() => {
    let paletteIndex = 0;
    return CATEGORY_ORDER.map((category) => ({
      category,
      items: BLOCK_LIBRARY.map((def, defIndex) => ({ def, defIndex })).filter(
        ({ def }) => def.category === category,
      ),
    }))
      .filter((g) => g.items.length > 0)
      .map((g) => ({
        ...g,
        items: g.items.map((item) => ({ ...item, paletteIndex: paletteIndex++ })),
      }));
  })();

  const gruposVisiveis = groupedBlocks
    .map((g) => ({
      ...g,
      items: filtrarBlocos(
        g.items,
        buscaDeBloco,
        (c) => BLOCK_CATEGORY_LABELS[c as keyof typeof BLOCK_CATEGORY_LABELS] ?? c,
      ) as typeof g.items,
    }))
    .filter((g) => g.items.length > 0);
  const buscando = normalizar(buscaDeBloco).length > 0;
  const achados = gruposVisiveis.reduce((n, g) => n + g.items.length, 0);

  const PainelModelos = (
    <div className="p-3 border-b">
      <h3 className="font-bold text-sm mb-2">Modelos prontos</h3>
      <p className="text-[11px] text-muted-foreground mb-3">
        Insere uma etapa completa, já montada — é só personalizar os textos.
      </p>
      <div className="space-y-1.5">
        {STEP_TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => addStepTemplate(t.id)}
            className="w-full flex items-start gap-2.5 rounded-lg border p-2 text-left transition-all hover:border-foreground/20 hover:bg-muted/60"
          >
            <span className="text-base leading-none mt-0.5">{t.emoji}</span>
            <span className="min-w-0">
              <span className="block text-xs font-semibold leading-tight">{t.name}</span>
              <span className="block text-[11px] text-muted-foreground leading-tight mt-0.5">
                {t.description}
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );

  const PainelBlocos = (
    <div className="p-3 border-b">
      <h3 className="font-bold text-sm mb-2 max-lg:sr-only">Blocos</h3>
      {/* Dizer ONDE o bloco vai cair é metade do conserto: antes cada clique
            criava uma etapa nova e não havia como saber (nem escolher) o
            destino. Clicar aqui leva à etapa alvo na lista abaixo. */}
      {targetStep ? (
        <button
          type="button"
          onClick={() => {
            setActiveStepId(targetStep.id);
            setExpandedSteps((prev) => new Set(prev).add(targetStep.id));
          }}
          className="mb-3 flex w-full items-center gap-1.5 rounded-lg border border-border bg-muted/50 px-2 py-1.5 text-left text-[11px] transition-colors hover:bg-muted"
        >
          <LayoutGrid className="h-3 w-3 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">
            Adicionando na <strong className="font-semibold">Etapa {targetStepIndex + 1}</strong>
            {targetStep.blockIds.length > 0 &&
              ` · ${targetStep.blockIds.length} componente${targetStep.blockIds.length > 1 ? "s" : ""}`}
          </span>
        </button>
      ) : (
        <p className="text-[11px] text-muted-foreground mb-3">
          O primeiro bloco cria a Etapa 1. Depois, cada bloco entra na etapa selecionada.
        </p>
      )}
      {/* Busca na paleta: são 50 blocos em 11 categorias, e achar "resposta
            em vídeo" dependia de saber que ele mora em Captura. */}
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={buscaDeBloco}
          onChange={(e) => setBuscaDeBloco(e.target.value)}
          placeholder="Buscar bloco"
          aria-label="Buscar bloco na paleta"
          className="h-8 pl-8 pr-7 text-xs"
        />
        {buscando && (
          <button
            type="button"
            onClick={() => setBuscaDeBloco("")}
            aria-label="Limpar busca"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground mb-3">
        {buscando
          ? `${achados} bloco${achados === 1 ? "" : "s"} para "${buscaDeBloco.trim()}"`
          : isDesktop
            ? "Arraste até o canvas ou clique para adicionar"
            : "Toque num bloco para adicionar"}
      </p>
      <div data-tutorial="componentes">
        <Droppable droppableId="palette" isDropDisabled>
          {(provided) => (
            <div ref={provided.innerRef} {...provided.droppableProps}>
              {/* Buscando, as categorias abrem TODAS: um resultado escondido
                    atrás de uma seção fechada é o mesmo que nenhum resultado. */}
              <Accordion
                type="multiple"
                value={buscando ? gruposVisiveis.map((g) => g.category) : undefined}
                defaultValue={CATEGORY_ORDER}
                className="space-y-1"
              >
                {gruposVisiveis.map(({ category, items }) => (
                  <AccordionItem key={category} value={category} className="border-b-0">
                    <AccordionTrigger className="py-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide hover:no-underline">
                      {BLOCK_CATEGORY_LABELS[category]}
                    </AccordionTrigger>
                    <AccordionContent className="pb-2 pt-0">
                      <div className="grid grid-cols-2 gap-1.5">
                        {items.map(({ def, defIndex, paletteIndex }) => (
                          <Draggable
                            key={def.id ?? def.type}
                            draggableId={`palette-${def.id ?? def.type}`}
                            index={paletteIndex}
                          >
                            {(dragProvided, dragSnapshot) => (
                              <div
                                ref={dragProvided.innerRef}
                                {...dragProvided.draggableProps}
                                {...dragProvided.dragHandleProps}
                                role="button"
                                tabIndex={0}
                                onClick={() => addBlock(defIndex)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") addBlock(defIndex);
                                }}
                                title={def.description}
                                className={`relative text-left p-2 rounded-lg border hover:border-foreground/20 hover:bg-muted/60 transition-all cursor-grab active:cursor-grabbing select-none ${
                                  dragSnapshot.isDragging
                                    ? "shadow-xl ring-2 ring-[var(--selecao-anel)] bg-card"
                                    : ""
                                }`}
                              >
                                <GripVertical className="absolute right-1 top-1 h-3 w-3 text-muted-foreground opacity-40" />
                                <def.icon className="h-4 w-4 mb-1 text-foreground" />
                                <div className="text-xs font-semibold leading-tight pr-3">
                                  {def.label}
                                </div>
                              </div>
                            )}
                          </Draggable>
                        ))}
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
              {provided.placeholder}
            </div>
          )}
        </Droppable>
      </div>
    </div>
  );

  const PainelEtapas = (
    <div className="p-3" data-tutorial="etapas">
      <div className="flex items-center justify-between mb-1 max-lg:justify-end">
        <h3 className="font-bold text-sm max-lg:sr-only">Etapas ({steps.length})</h3>
        <button
          onClick={() => navigate({ to: "/quizzes/$id/design", params: { id } })}
          className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
        >
          <Palette className="h-3 w-3" /> Design
        </button>
      </div>
      <p className="mb-2 text-[11px] text-muted-foreground">
        Cada etapa é uma tela do quiz e cabe quantos componentes você quiser.
      </p>
      <Button variant="outline" size="sm" className="mb-2.5 w-full" onClick={addStep}>
        <Plus className="mr-1.5 h-3.5 w-3.5" />
        Nova etapa
      </Button>
      <Droppable droppableId="steps">
        {(stepsProvided) => (
          <div className="space-y-2" ref={stepsProvided.innerRef} {...stepsProvided.droppableProps}>
            {steps.map((step, stepIdx) => {
              const stepBlocks = step.blockIds
                .map((bid) => schema.blocks.find((b) => b.id === bid))
                .filter(Boolean) as QuizBlock[];
              const firstBlock = stepBlocks[0];
              const firstDef = firstBlock
                ? BLOCK_LIBRARY.find((d) => d.type === firstBlock.type)
                : undefined;
              // TODA etapa expande — inclusive a de um componente só.
              //
              // Antes, etapa com 1 bloco virava "solo": sem seta, sem área de
              // solta. Como todo bloco novo nascia na própria etapa, nenhuma
              // etapa jamais chegava a dois componentes: ela nascia solo e
              // solo não recebia nada. Era o beco sem saída que fazia parecer
              // que "cada bloco vira uma etapa".
              const expanded = expandedSteps.has(step.id);
              const isTarget = step.id === targetStep?.id;
              const resumoDaEtapa = resumirEtapa({
                id: step.id,
                indice: stepIdx,
                nome: step.name,
                categorias: stepBlocks.map(
                  (b) => BLOCK_LIBRARY.find((d) => d.type === b.type)?.category ?? "conteudo",
                ),
                conversao: conversaoPorEtapa.get(step.id),
              });
              return (
                <Draggable key={step.id} draggableId={`step-drag-${step.id}`} index={stepIdx}>
                  {(stepDragProvided, stepDragSnapshot) => (
                    <div
                      ref={stepDragProvided.innerRef}
                      {...stepDragProvided.draggableProps}
                      className={`rounded-xl border transition-all ${
                        stepDragSnapshot.isDragging
                          ? "shadow-lg bg-card ring-2 ring-[var(--selecao-anel)]"
                          : isTarget
                            ? "border-[var(--selecao-borda)] bg-[var(--selecao-suave)]"
                            : "border-transparent"
                      }`}
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        /* Clicar na etapa a torna o destino dos próximos
                             componentes — é assim que se escolhe onde montar. */
                        onClick={() => {
                          setActiveStepId(step.id);
                          toggleStepExpanded(step.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key !== "Enter") return;
                          setActiveStepId(step.id);
                          toggleStepExpanded(step.id);
                        }}
                        className={`group flex items-center gap-2.5 px-2.5 py-2.5 rounded-xl cursor-pointer transition-all ${
                          expanded ? "bg-muted" : "hover:bg-muted border border-transparent"
                        }`}
                      >
                        <div
                          {...stepDragProvided.dragHandleProps}
                          className="shrink-0 cursor-grab active:cursor-grabbing opacity-40 group-hover:opacity-100 transition-opacity"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <GripVertical className="h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                        {/* Mesma tinta da trilha: é por ela que se mapeia uma
                            lista na outra sem contar posição. */}
                        <div
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                          style={{
                            background: `${resumoDaEtapa.tinta}24`,
                            color: resumoDaEtapa.tinta,
                          }}
                        >
                          {firstDef ? (
                            <firstDef.icon className="h-3.5 w-3.5" />
                          ) : (
                            <LayoutGrid className="h-3.5 w-3.5" />
                          )}
                        </div>
                        {/* Verificado na tela: o nome vinha cortado em ~10
                              caracteres ("Telefone ...", "Grade 2 ..."), porque
                              nome e descrição do primeiro bloco disputavam UMA
                              linha com quatro ícones num painel de 240px. Agora
                              o nome da etapa fica sozinho na primeira linha e o
                              bloco desce para a segunda, junto da contagem. */}
                        {/* A segunda linha fala a MESMA língua da trilha, pelo
                            mesmo `resumirEtapa`. Medido em 07/10: a trilha dizia
                            "Pergunta" e a lista dizia "1 comp. · Quando você se
                            olha no espelho ou aparece em uma fo…" para a MESMA
                            etapa, na mesma tela. O eco do título do primeiro
                            bloco chegava truncado no meio da frase, repetia o
                            que o canvas já mostra, e o nome da etapa ("Dor
                            principal") já distingue melhor do que ele. */}
                        <div className="min-w-0 flex-1 space-y-0.5">
                          {/* O número desce para a segunda linha.
                              Na primeira ele custava 22px do NOME, que é o
                              identificador principal: medido na tela, 13 dos 24
                              nomes passaram a chegar cortados ("Vídeo de a…",
                              "Dor princi…"). Embaixo ele convive com a natureza
                              sem disputar espaço com nada. */}
                          {/* Renomear SEM sair da lista.
                              Até aqui o nome da etapa só podia ser dado no
                              fluxograma — e é ele que identifica o destino no
                              seletor de salto, além de aparecer na trilha e
                              nesta lista. Quem nunca abria o fluxograma ficava
                              com todas as etapas sem nome, e o seletor caía no
                              título do primeiro bloco. */}
                          {renomeando === step.id ? (
                            <input
                              autoFocus
                              value={rascunhoDoNome}
                              onChange={(e) => setRascunhoDoNome(e.target.value)}
                              onClick={(e) => e.stopPropagation()}
                              onBlur={() => confirmarNome(step.id)}
                              onKeyDown={(e) => {
                                e.stopPropagation();
                                if (e.key === "Enter") confirmarNome(step.id);
                                if (e.key === "Escape") setRenomeando(null);
                              }}
                              placeholder={`Etapa ${stepIdx + 1}`}
                              aria-label={`Nome da etapa ${stepIdx + 1}`}
                              className="w-full rounded border bg-background px-1.5 py-0.5 text-xs font-semibold outline-none focus-visible:ring-1 focus-visible:ring-[var(--selecao)]"
                            />
                          ) : (
                            <div
                              className="truncate text-xs font-semibold leading-[1.35]"
                              title={
                                step.name ? undefined : "Sem nome — clique no lápis para nomear"
                              }
                            >
                              {step.name || `Etapa ${stepIdx + 1}`}
                            </div>
                          )}
                          <div className="truncate text-[11px] leading-[1.35] text-muted-foreground">
                            <span className="tabular-nums">
                              {String(stepIdx + 1).padStart(2, "0")}
                            </span>
                            {" · "}
                            {stepBlocks.length === 0
                              ? "Vazia — escolha um bloco"
                              : `${resumoDaEtapa.rotuloDaNatureza}${stepBlocks.length > 1 ? ` · ${stepBlocks.length} itens` : ""}`}
                          </div>
                        </div>
                        <SeloDeConversao dados={conversaoPorEtapa.get(step.id)} />
                        {/* Duplicar e excluir só aparecem com o ponteiro em
                              cima: quatro ícones permanentes espremiam o nome. */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setRascunhoDoNome(step.name ?? "");
                            setRenomeando(step.id);
                          }}
                          className="hidden shrink-0 text-muted-foreground transition-opacity hover:text-foreground group-hover:block"
                          aria-label={`Renomear ${step.name || `Etapa ${stepIdx + 1}`}`}
                          title="Renomear etapa"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicateStep(step.id);
                          }}
                          className="hidden shrink-0 text-muted-foreground transition-opacity hover:text-foreground group-hover:block"
                          aria-label={`Duplicar ${step.name || `Etapa ${stepIdx + 1}`}`}
                          title="Duplicar etapa"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteStep(step.id);
                          }}
                          className="hidden shrink-0 text-muted-foreground transition-opacity hover:text-destructive group-hover:block"
                          aria-label={`Excluir ${step.name || `Etapa ${stepIdx + 1}`} e seus componentes`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        {expanded ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        )}
                      </div>
                      {expanded && (
                        <label
                          className="mb-1 ml-6 flex w-fit cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            className="h-3 w-3 accent-current"
                            checked={step.showBack !== false}
                            onChange={(e) =>
                              applySteps((prev) =>
                                getSteps(prev, { keepEmpty: true }).map((x) =>
                                  x.id === step.id ? { ...x, showBack: e.target.checked } : x,
                                ),
                              )
                            }
                          />
                          Mostrar botão voltar nesta etapa
                        </label>
                      )}
                      {expanded && (
                        <DesignDaEtapa
                          step={step}
                          design={schema.design}
                          onChange={(patch) =>
                            applySteps((prev) =>
                              getSteps(prev, { keepEmpty: true }).map((x) =>
                                x.id === step.id ? { ...x, design: { ...x.design, ...patch } } : x,
                              ),
                            )
                          }
                        />
                      )}
                      {expanded && (
                        <Droppable droppableId={`step-${step.id}`}>
                          {(moduleProvided) => (
                            <div
                              className="space-y-1 pl-6 pr-1 pb-1.5 pt-0.5"
                              ref={moduleProvided.innerRef}
                              {...moduleProvided.droppableProps}
                            >
                              {stepBlocks.length === 0 && (
                                <p className="rounded-lg border border-dashed px-2 py-4 text-center text-[11px] text-muted-foreground">
                                  {isTarget
                                    ? "Clique num bloco da paleta — ele entra aqui."
                                    : "Etapa vazia. Selecione-a para adicionar componentes."}
                                </p>
                              )}
                              {stepBlocks.map((b, bi) => {
                                const def = BLOCK_LIBRARY.find((d) => d.type === b.type);
                                return (
                                  <Draggable key={b.id} draggableId={b.id} index={bi}>
                                    {(dragProvided, dragSnapshot) => (
                                      <div
                                        ref={dragProvided.innerRef}
                                        {...dragProvided.draggableProps}
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => {
                                          setActiveBlockId(b.id);
                                          setMobilePanel("inspector");
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") {
                                            setActiveBlockId(b.id);
                                            setMobilePanel("inspector");
                                          }
                                        }}
                                        className={`group flex items-center gap-2 px-2 py-2 rounded-lg cursor-pointer transition-all ${
                                          dragSnapshot.isDragging
                                            ? "shadow-lg bg-card ring-2 ring-[var(--selecao-anel)]"
                                            : activeBlockId === b.id
                                              ? "border border-[var(--selecao-borda)] bg-[var(--selecao-suave)]"
                                              : "hover:bg-background border border-transparent"
                                        }`}
                                      >
                                        <div
                                          {...dragProvided.dragHandleProps}
                                          className="shrink-0 cursor-grab active:cursor-grabbing opacity-40 group-hover:opacity-100 transition-opacity"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          <GripVertical className="h-3 w-3 text-muted-foreground" />
                                        </div>
                                        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted">
                                          {def ? (
                                            <def.icon className="h-3 w-3 text-foreground" />
                                          ) : (
                                            <LayoutGrid className="h-3 w-3 text-foreground" />
                                          )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <div className="text-xs font-medium truncate">
                                            {b.title || b.resultTitle || def?.label || b.type}
                                          </div>
                                          <div className="text-[11px] text-muted-foreground truncate">
                                            {def?.label ?? b.type}
                                          </div>
                                        </div>
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            deleteBlock(b.id);
                                          }}
                                          className="shrink-0 opacity-40 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity"
                                          aria-label="Excluir componente"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </button>
                                      </div>
                                    )}
                                  </Draggable>
                                );
                              })}
                              {moduleProvided.placeholder}
                            </div>
                          )}
                        </Droppable>
                      )}
                    </div>
                  )}
                </Draggable>
              );
            })}
            {stepsProvided.placeholder}
            {steps.length === 0 && (
              <div className="text-center py-8 px-3 text-xs text-muted-foreground border border-dashed rounded-xl">
                <LayoutGrid className="h-5 w-5 mx-auto mb-1.5 opacity-40" />
                Nenhuma etapa ainda.
                <br />
                Adicione um bloco acima para começar.
              </div>
            )}
          </div>
        )}
      </Droppable>
    </div>
  );

  /* Coluna da esquerda em abas, e não um rolo só.
   *
   * Medido no navegador em 07/10, neste mesmo quiz de 24 etapas: a coluna
   * tinha 272px de largura, 796px visíveis e 4400px de conteúdo — 5,5 telas
   * de rolagem —, e o título "Etapas (24)" começava a 2787px do topo. Para
   * chegar na etapa 17 era preciso passar por cinquenta blocos de paleta.
   * Três assuntos diferentes empilhados num scroll só não é organização, é
   * ordem de chegada. */
  const paleta = (comEtapas: boolean) => {
    const aba = !comEtapas && abaEsquerda === "etapas" ? "blocos" : abaEsquerda;
    return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 gap-0.5 border-b bg-muted/30 p-1">
        {(
          [
            ["blocos", "Blocos", null],
            ["modelos", "Modelos", null],
            ["etapas", "Etapas", steps.length],
          ] as const
        )
          .filter(([chave]) => comEtapas || chave !== "etapas")
          .map(([chave, rotulo, contagem]) => (
          <button
            key={chave}
            type="button"
            onClick={() => setAbaEsquerda(chave)}
            aria-current={aba === chave}
            className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 max-lg:min-h-11 max-lg:text-sm text-xs font-semibold transition-colors ${
              aba === chave
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {rotulo}
            {contagem !== null && (
              <span className="rounded-full bg-muted px-1.5 text-[10px] tabular-nums text-muted-foreground">
                {contagem}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {aba === "blocos" && PainelBlocos}
        {aba === "modelos" && PainelModelos}
        {aba === "etapas" && PainelEtapas}
      </div>
    </div>
    );
  };

  return createPortal(
    <DragDropContext onDragEnd={handleDragEnd}>
      <div className="fixed inset-0 flex flex-col bg-background z-40">
        {/* Topbar */}
        {/* Barra do construtor.
         *
         * A versão anterior enfileirava 18 controles com o MESMO peso visual —
         * navegação, ajuste, estado e ação, todos `outline` lado a lado. Medido
         * no navegador em 05/10: ela pedia 1907px numa janela de 1728, com
         * `flex-wrap: nowrap` e sem rolagem. `Publicado` ficava inteiramente
         * fora da tela e `Publicar alterações` cortado ao meio — não dava para
         * publicar. No canto esquerdo os ícones de dispositivo colidiam com o
         * botão Voltar e com o título.
         *
         * Agora o agrupamento é por natureza, não por ordem de chegada:
         * contexto à esquerda, pré-visualização no meio, e à direita um menu
         * `Ver` para os destinos, um `⋯` para o que se mexe uma vez, e só então
         * as duas ações. O acento fica em UM lugar — Publicar —, como manda o
         * DESIGN.md: "o acento marca a coisa mais importante da tela e some no
         * resto".
         */}
        <header className="h-14 border-b flex items-center gap-2 px-2 sm:px-4 shrink-0 max-md:h-auto max-md:min-h-14 max-md:pt-[env(safe-area-inset-top)]">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            <Button asChild variant="ghost" size="sm" className="shrink-0 px-2">
              <Link to="/quizzes" aria-label="Voltar para a lista de quizzes">
                <ArrowLeft className="h-4 w-4" />
              </Link>
            </Button>
            <div className="min-w-0 border-l pl-2 sm:pl-3">
              <h1 className="truncate text-sm font-bold leading-tight">{quiz?.name ?? "Quiz"}</h1>
              {/* O subtítulo era a palavra "Builder" — informação que a pessoa
                  já tem, ocupando a linha onde cabe o que ela não tem. */}
              <p className="mt-0.5 truncate text-[11px] leading-none text-muted-foreground">
                {saveError
                  ? "Erro ao salvar"
                  : saving
                    ? "Salvando…"
                    : dirty
                      ? "Não salvo"
                      : hasUnpublishedChanges
                        ? "Salvo — fora do ar"
                        : lastSavedAt
                          ? `Salvo ${lastSavedAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
                          : "Salvo"}
              </p>
            </div>
            {saveError && (
              <button
                onClick={() => handleSave()}
                className="shrink-0 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-1 text-[11px] font-semibold text-destructive transition-colors hover:bg-destructive/20"
                title="Falha ao salvar — clique para tentar de novo"
              >
                <AlertCircle className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="hidden shrink-0 items-center gap-1 rounded-lg border p-0.5 md:flex">
            {(
              [
                ["mobile", Smartphone, "celular"],
                ["tablet", Tablet, "tablet"],
                ["desktop", Monitor, "desktop"],
              ] as const
            ).map(([valor, Icone, rotulo]) => (
              <Button
                key={valor}
                size="sm"
                variant={device === valor ? "secondary" : "ghost"}
                onClick={() => setDevice(valor)}
                aria-label={`Visualizar em ${rotulo}`}
                aria-pressed={device === valor}
                className="px-2"
              >
                <Icone className="h-4 w-4" />
              </Button>
            ))}
          </div>

          <div className="flex flex-1 items-center justify-end gap-1 max-lg:flex-none sm:gap-1.5">
            {/* Celular e tablet: o que não é montar nem publicar mora num menu só. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-11 w-11 lg:hidden" aria-label="Menu do quiz">
                  <MoreHorizontal className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-[70dvh] w-64 overflow-y-auto [&_[role^=menuitem]]:min-h-11">
                <DropdownMenuItem onClick={() => handleSave()} disabled={saving || !dirty}>
                  <Save className="mr-2 h-4 w-4" /> {dirty ? "Salvar agora" : "Tudo salvo"}
                </DropdownMenuItem>
                <DropdownMenuCheckboxItem checked={autosave} onCheckedChange={setAutosave}>
                  Salvamento automático
                </DropdownMenuCheckboxItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setSettingsOpen(true)}>
                  <Settings className="mr-2 h-4 w-4" /> Configurações
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setAccessRulesOpen(true)}>
                  <ShieldCheck className="mr-2 h-4 w-4" /> Regras de acesso
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate({ to: "/quizzes/$id/results", params: { id } })}>
                  <Trophy className="mr-2 h-4 w-4" /> Resultados
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Acompanhar</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => navigate({ to: "/quizzes/$id/insights", params: { id } })}>
                  <Sparkles className="mr-2 h-4 w-4" /> Análise
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate({ to: "/quizzes/$id/responses", params: { id } })}>
                  <ClipboardList className="mr-2 h-4 w-4" /> Respostas
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate({ to: "/quizzes/$id/leads", params: { id } })}>
                  <Users className="mr-2 h-4 w-4" /> Leads
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate({ to: "/quizzes/$id/performance", params: { id } })}>
                  <TrendingUp className="mr-2 h-4 w-4" /> Performance
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <div className="contents max-lg:hidden">
            {/* Os cinco destinos que antes eram cinco botões. Nenhum deles é
                usado enquanto se monta a tela: são para DEPOIS, quando o quiz
                já está no ar. Não competem com Publicar. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5 px-2 sm:px-3">
                  <Eye className="h-4 w-4" />
                  <span className="hidden sm:inline">Ver</span>
                  <ChevronDown className="h-3 w-3 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel>Acompanhar</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => navigate({ to: "/quizzes/$id/insights", params: { id } })}
                >
                  <Sparkles className="mr-2 h-4 w-4" /> Análise
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => navigate({ to: "/quizzes/$id/responses", params: { id } })}
                >
                  <ClipboardList className="mr-2 h-4 w-4" /> Respostas
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => navigate({ to: "/quizzes/$id/leads", params: { id } })}
                >
                  <Users className="mr-2 h-4 w-4" /> Leads
                </DropdownMenuItem>
                {/* A tela de Performance existia pronta — inícios, conclusões,
                    taxa, série diária, exportação — e NENHUM lugar do app
                    levava até ela. Construída e órfã é o mesmo que não ter. */}
                <DropdownMenuItem
                  onClick={() => navigate({ to: "/quizzes/$id/performance", params: { id } })}
                >
                  <TrendingUp className="mr-2 h-4 w-4" /> Performance
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Montar</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => navigate({ to: "/quizzes/$id/flow", params: { id } })}
                >
                  <Workflow className="mr-2 h-4 w-4" /> Fluxo
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => navigate({ to: "/quizzes/$id/results", params: { id } })}
                >
                  <Trophy className="mr-2 h-4 w-4" /> Resultados
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => navigate({ to: "/quizzes/$id/preview", params: { id } })}
                >
                  <Eye className="mr-2 h-4 w-4" /> Abrir pré-visualização
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Design continua visível: é trabalho de montagem, não de depois. */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate({ to: "/quizzes/$id/design", params: { id } })}
              className="gap-1.5 px-2 sm:px-3"
              data-tutorial="design"
            >
              <Palette className="h-4 w-4" />
              <span className="hidden lg:inline">Design</span>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="px-2" aria-label="Mais opções do quiz">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem onClick={() => setSettingsOpen(true)}>
                  <Settings className="mr-2 h-4 w-4" /> Configurações
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setAccessRulesOpen(true)}>
                  <ShieldCheck className="mr-2 h-4 w-4" /> Regras de acesso
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem checked={autosave} onCheckedChange={setAutosave}>
                  Salvamento automático
                </DropdownMenuCheckboxItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={tutorial.reabrir}>
                  <HelpCircle className="mr-2 h-4 w-4" /> Rever o tutorial
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              size="sm"
              onClick={() => handleSave()}
              disabled={saving || !dirty}
              variant="ghost"
              className="gap-1.5 px-2 sm:px-3"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span className="hidden sm:inline">Salvar</span>
            </Button>
            </div>

            {/* A ÚNICA coisa com acento na barra. Quando há rascunho fora do ar,
                publicar as mudanças é a ação; senão, é pôr o quiz no ar. Dois
                botões cheios lado a lado seria disputar a mesma atenção. */}
            {hasUnpublishedChanges ? (
              <Button
                size="sm"
                onClick={handlePublishChanges}
                disabled={publishing || saving}
                className="gap-1.5 px-2.5 shadow-sm sm:px-3"
                data-tutorial="publicar"
              >
                {publishing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UploadCloud className="h-4 w-4" />
                )}
                <span className="hidden max-lg:inline sm:inline">Publicar</span>
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={handleTogglePublish}
                disabled={publishing}
                variant={quiz?.status === "published" ? "outline" : "default"}
                className={`gap-1.5 px-2.5 sm:px-3 ${
                  quiz?.status === "published"
                    ? "border-[var(--sucesso-borda)] text-[var(--sucesso)]"
                    : "shadow-sm"
                }`}
                data-tutorial="publicar"
              >
                {publishing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Rocket className="h-4 w-4" />
                )}
                <span className="hidden max-lg:inline sm:inline">
                  {quiz?.status === "published" ? "No ar" : "Publicar"}
                </span>
              </Button>
            )}
          </div>
        </header>

        <EditLockBanner trava={trava} />

        {tutorial.aberto && (
          <TutorialGuiado
            passos={PASSOS_DO_CONSTRUTOR}
            onFechar={tutorial.fechar}
            onPainel={(painel) => setAbaEsquerda(painel as "blocos" | "modelos" | "etapas")}
          />
        )}

        {/* 3-column layout on desktop, single column + drawers on mobile/tablet */}
        <div className="flex-1 flex overflow-hidden">
          <aside className="hidden w-72 shrink-0 overflow-hidden border-r bg-card lg:block">
            {isDesktop && paleta(true)}
          </aside>

          <main className="flex-1 overflow-hidden" data-tutorial="canvas">
            <QuizPreview
              schema={schema}
              activeBlockId={activeBlockId}
              onSelectBlock={(blockId) => {
                // No toque, o primeiro escolhe (e mostra mover e excluir); o segundo abre a edição.
                if (!isDesktop && blockId !== activeBlockId) {
                  setActiveBlockId(blockId);
                  const etapa = steps.find((s) => s.blockIds.includes(blockId));
                  if (etapa) setActiveStepId(etapa.id);
                  return;
                }
                setActiveBlockId(blockId);
                setMobilePanel("inspector");
              }}
              onDeleteBlock={(blockId) => deleteBlock(blockId)}
              onDeleteStep={deleteStep}
              device={celular ? "mobile" : device}
              compacto={!isDesktop}
              onAbrirEtapas={() => setMobilePanel("steps")}
              onRequestAddBlock={!isDesktop ? () => setMobilePanel("blocks") : undefined}
              /* Canvas e painel olham pra mesma etapa: selecionar um bloco na
               lista traz o canvas junto, e navegar no canvas muda o destino
               dos próximos componentes. */
              currentStepId={targetStep?.id ?? null}
              /* A trilha mostra a conversão medida de cada etapa: é o mesmo
                 número do selo da lista, agora visível enquanto se monta. */
              conversaoPorEtapa={conversaoPorEtapa}
              onAdicionarEtapa={addStep}
              onChangeStep={(stepId) => {
                setActiveStepId(stepId);
                setActiveBlockId(null);
                setExpandedSteps((prev) => new Set(prev).add(stepId));
              }}
            />
          </main>

          <QuizInspector
            quizId={id}
            block={activeBlock}
            blocks={schema.blocks}
            steps={steps}
            design={schema.design}
            onChangeBlock={patchBlock}
            onDeleteBlock={() => deleteBlock()}
            onChangeDesign={(patch) =>
              updateSchema((prev) => ({ ...prev, design: { ...prev.design, ...patch } }))
            }
            onMoveBlockIntoContainer={moveBlockIntoContainer}
            onRemoveChildFromContainer={removeChildFromContainer}
            onReorderContainerChildren={reorderContainerChildren}
            onAddChildToContainer={addChildToContainer}
            onDeleteChildBlock={deleteBlock}
            onSelectBlock={(blockId) => setActiveBlockId(blockId)}
            className="hidden lg:block w-80 border-l bg-card overflow-y-auto"
            data-tutorial="inspetor"
          />
        </div>

        {!isDesktop && (
          <BarraDoEditor
            bloco={
              activeBlock
                ? {
                    nome:
                      activeBlock.title ||
                      activeBlock.resultTitle ||
                      BLOCK_LIBRARY.find((d) => d.type === activeBlock.type)?.label ||
                      activeBlock.type,
                  }
                : null
            }
            onEditar={() => setMobilePanel("inspector")}
            onSubir={posicaoDoBloco > 0 ? () => moverBloco(-1) : undefined}
            onDescer={
              etapaDoBloco && posicaoDoBloco >= 0 && posicaoDoBloco < etapaDoBloco.blockIds.length - 1
                ? () => moverBloco(1)
                : undefined
            }
            onExcluir={() => deleteBlock()}
            onSoltar={() => setActiveBlockId(null)}
            onEtapas={() => setMobilePanel("steps")}
            onNovoBloco={() => setMobilePanel("blocks")}
            onFluxo={() => navigate({ to: "/quizzes/$id/flow", params: { id } })}
            onDesign={() => navigate({ to: "/quizzes/$id/design", params: { id } })}
            onPrevia={() => navigate({ to: "/quizzes/$id/preview", params: { id } })}
          />
        )}

        {/* Folhas do celular e do tablet: sobem do rodapé. */}
        {(
          [
            ["blocks", "Adicionar bloco"],
            ["steps", `Etapas (${steps.length})`],
            ["inspector", activeBlock ? "Editar bloco" : "Design do quiz"],
          ] as const
        ).map(([painel, titulo]) => (
          <Sheet
            key={painel}
            open={!isDesktop && mobilePanel === painel}
            onOpenChange={(open) => !open && setMobilePanel(null)}
          >
            <SheetContent
              side="bottom"
              className="folha-do-editor flex h-[89dvh] flex-col gap-0 rounded-t-[21px] p-0 lg:hidden [&>button]:hidden"
              aria-describedby={undefined}
            >
              {/* Título e "Concluído" numa linha própria: o X padrão caía em cima das abas. */}
              <div className="flex shrink-0 items-center gap-[13px] border-b py-1.5 pl-4 pr-2">
                <SheetTitle className="min-w-0 flex-1 truncate text-[18px] leading-[23px]">{titulo}</SheetTitle>
                <Button variant="ghost" className="h-11 font-semibold text-primary" onClick={() => setMobilePanel(null)}>
                  Concluído
                </Button>
              </div>
              {painel === "blocks" && <div className="min-h-0 flex-1">{paleta(false)}</div>}
              {painel === "steps" && <div className="min-h-0 flex-1 overflow-y-auto">{PainelEtapas}</div>}
              {painel === "inspector" && (
              <QuizInspector
                quizId={id}
                block={activeBlock}
                blocks={schema.blocks}
                steps={steps}
                design={schema.design}
                onChangeBlock={patchBlock}
                onDeleteBlock={() => deleteBlock()}
                onChangeDesign={(patch) =>
                  updateSchema((prev) => ({ ...prev, design: { ...prev.design, ...patch } }))
                }
                onMoveBlockIntoContainer={moveBlockIntoContainer}
                onRemoveChildFromContainer={removeChildFromContainer}
                onReorderContainerChildren={reorderContainerChildren}
                onAddChildToContainer={addChildToContainer}
                onDeleteChildBlock={deleteBlock}
                onSelectBlock={(blockId) => setActiveBlockId(blockId)}
                dndScope="mobile"
                className="min-h-0 w-full flex-1 overflow-y-auto"
              />
              )}
            </SheetContent>
          </Sheet>
        ))}

        <AccessRulesDialog quizId={id} open={accessRulesOpen} onOpenChange={setAccessRulesOpen} />

        {company?.id && (
          <QuizSettingsDialog
            quizId={id}
            companyId={company.id}
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            onSaved={setQuiz}
          />
        )}
      </div>
    </DragDropContext>,
    document.body,
  );
}

/**
 * Nota de conversão da etapa.
 *
 * Fica silencioso quando não há visitante suficiente: uma etapa com 3 visitas e
 * um desistente daria "33%" e pintaria de vermelho algo que não foi medido.
 */
function SeloDeConversao({ dados }: { dados?: ConversaoDaEtapa }) {
  if (!dados || dados.visitantes === 0) return null;

  if (dados.taxa === null) {
    return (
      /* Ícone desenhado, e não o emoji 👤: o emoji é desenhado pelo sistema,
         muda de forma e de cor entre Mac, Windows e Android, e não acompanha a
         tinta do texto ao lado. Também era mais largo que o número que ele
         acompanha, e numa linha de 259px cada pixel estava tirando letra do
         nome da etapa. */
      <span
        className="flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground"
        title={
          dados.visitantes < MINIMO_PARA_NOTA
            ? `${dados.visitantes} visitante(s) — precisa de ${MINIMO_PARA_NOTA} para uma taxa confiável`
            : "Última etapa: não existe etapa posterior para medir avanço"
        }
      >
        {dados.visitantes}
        <Users className="h-3 w-3" aria-hidden />
      </span>
    );
  }

  const { cor, rotulo } = CORES_DE_FAIXA[dados.faixa];
  return (
    <span
      className="shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums"
      style={{ background: `${cor}22`, color: cor }}
      title={`${rotulo} — ${dados.avancaram} de ${dados.visitantes} visitantes avançaram (30 dias)`}
    >
      {Math.round(dados.taxa * 100)}%
    </span>
  );
}

/**
 * Sobrescrita de design de UMA etapa.
 *
 * Fica recolhido por padrão: a imensa maioria das etapas segue o funil, e um
 * painel de cores aberto em todas elas afogaria a lista. Cada campo vazio
 * significa "herda" — e o botão devolve a etapa inteira ao tema.
 */
function DesignDaEtapa({
  step,
  design,
  onChange,
}: {
  step: QuizStep;
  design: QuizSchema["design"];
  onChange: (patch: Partial<QuizSchema["design"]>) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const proprio = !!step.design && Object.values(step.design).some((v) => v);

  const cor = (rotulo: string, chave: "background" | "surface" | "primary" | "text") => (
    <div className="flex items-center gap-1.5">
      <span className="w-16 shrink-0 text-[11px] text-muted-foreground">{rotulo}</span>
      <input
        type="color"
        value={(step.design?.[chave] as string) ?? (design[chave] as string) ?? "#000000"}
        onChange={(e) => onChange({ [chave]: e.target.value })}
        className="h-6 w-7 shrink-0 cursor-pointer rounded border bg-transparent p-0.5"
      />
      {step.design?.[chave] && (
        <button
          onClick={() => onChange({ [chave]: undefined })}
          className="text-[11px] text-muted-foreground hover:text-foreground"
        >
          herdar
        </button>
      )}
    </div>
  );

  return (
    <div className="ml-6 mb-1" onClick={(e) => e.stopPropagation()}>
      <button
        onClick={() => setAberto((v) => !v)}
        className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
      >
        <Palette className="h-3 w-3" />
        Design desta etapa
        {proprio && (
          <span className="rounded-full bg-muted px-1 text-[11px] text-muted-foreground">
            próprio
          </span>
        )}
      </button>
      {aberto && (
        <div className="mt-1.5 space-y-1 rounded-lg border p-2">
          {cor("Fundo", "background")}
          {cor("Superfície", "surface")}
          {cor("Destaque", "primary")}
          {cor("Texto", "text")}
          {proprio && (
            <button
              onClick={() =>
                onChange({
                  background: undefined,
                  surface: undefined,
                  primary: undefined,
                  text: undefined,
                })
              }
              className="mt-1 w-full rounded border py-1 text-[11px] text-muted-foreground hover:text-foreground"
            >
              Herdar tudo do tema
            </button>
          )}
        </div>
      )}
    </div>
  );
}
