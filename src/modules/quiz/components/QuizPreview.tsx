import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { HtmlIsolado } from "./HtmlIsolado";
import { Droppable, Draggable } from "@hello-pangea/dnd";
import {
  GripVertical,
  Sparkles,
  Hourglass,
  CheckCircle2,
  Bell,
  Gift,
  BellRing,
  X,
  Eye,
  PhoneCall,
  Check,
  Video,
  ArrowDown,
  Trash2,
} from "lucide-react";
import type { QuizBlock, QuizDesign, QuizSchema } from "../types";
import { getSteps } from "../lib/steps";
import { designDaEtapa } from "../lib/temaDoBloco";
import { TrilhaDeEtapas } from "./TrilhaDeEtapas";
import { NavegadorDeEtapa } from "./NavegadorDeEtapa";
import { resumirEtapa } from "../lib/trilhaDeEtapas";
import { DISPOSITIVOS, larguraQueCabe, mostrarDobra } from "../lib/dispositivoDoCanvas";
import { BLOCK_LIBRARY } from "../blocks-library";
import type { ConversaoDaEtapa } from "../lib/stepConversion";
import { RichText } from "./RichText";
import { getContrastText, normalizarCoresDoDesign, withAlpha } from "../lib/color";
import { getButtonStyle } from "../lib/buttonStyles";
import { parseRichText } from "../lib/richtext";
import { evaluatePercent } from "../lib/variables";
import {
  resolveBlockStyle,
  resolveTextStyle,
  classesDoBloco,
  justificarPeloAlinhamento,
  designDoBloco,
} from "../lib/blockStyle";
import { resolveContainerLayout, type Breakpoint } from "../lib/containerLayout";
import { larguraDoBloco } from "../lib/larguraDoBloco";
import { estiloDoAlerta } from "../lib/alerta";
import { BeforeAfterSlider } from "./BeforeAfterSlider";
import { CountdownTimer } from "./CountdownTimer";
import { AudioPlayer } from "./AudioPlayer";
import { ItensDeConteudo, SumarioDasRespostas, RedesSociais } from "./blocosDeConteudo";
import { getVideoEmbed } from "../lib/videoEmbed";
import { placeholderDoTelefone } from "../lib/formulario";
import { SchedulingField } from "./SchedulingField";

const CONTAINER_ALIGN_CSS: Record<string, React.CSSProperties["alignItems"]> = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  stretch: "stretch",
};
const CONTAINER_JUSTIFY_CSS: Record<string, React.CSSProperties["justifyContent"]> = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  stretch: "space-between",
};

interface Props {
  schema: QuizSchema;
  activeBlockId?: string | null;
  onSelectBlock?: (id: string) => void;
  /** Exclui o bloco direto do canvas (lixeira ao lado dele). Ausente na tela de Design. */
  onDeleteBlock?: (id: string) => void;
  /** Exclui a etapa inteira, pela lixeira da trilha. Ausente na tela de Design. */
  onDeleteStep?: (id: string) => void;
  device?: "mobile" | "tablet" | "desktop";
  // Em telas estreitas a paleta fica escondida atrás de um Sheet; quando fornecido,
  // o estado vazio mostra um botão de "Adicionar bloco" em vez de mandar o usuário
  // "arrastar da paleta" (que não está visível).
  onRequestAddBlock?: () => void;
  /** Celular e tablet: navegação de etapa em uma linha e prévia ocupando a largura. */
  compacto?: boolean;
  onAbrirEtapas?: () => void;
  /**
   * Etapa mostrada no canvas. O canvas exibe UMA etapa por vez, porque é isso
   * que o visitante vê: uma tela. Empilhar todas com um tracinho entre elas
   * fazia parecer que o quiz era uma página comprida.
   */
  currentStepId?: string | null;
  onChangeStep?: (stepId: string) => void;
  /** Conversão medida por etapa, para a trilha mostrar onde o funil vaza. */
  conversaoPorEtapa?: Map<string, ConversaoDaEtapa>;
  /** Ausente na tela de Design: lá a trilha navega, não constrói. */
  onAdicionarEtapa?: () => void;
}

// Largura fixa do quiz em qualquer dispositivo (mesmo padrão de QuizPlayer.tsx) — o
// conteúdo real sempre renderiza nessa largura, então o preview do Builder simula a
// viewport de cada dispositivo por fora, mas mantém o quiz nessa largura por dentro.
const QUIZ_MAX_WIDTH = 448;

export function QuizPreview({
  schema,
  activeBlockId,
  onSelectBlock,
  onDeleteBlock,
  onDeleteStep,
  device = "desktop",
  onRequestAddBlock,
  compacto = false,
  onAbrirEtapas,
  currentStepId,
  onChangeStep,
  conversaoPorEtapa,
  onAdicionarEtapa,
}: Props) {
  const { blocks } = schema;
  // keepEmpty: uma etapa recém-criada precisa aparecer no canvas mesmo antes de
  // ganhar o primeiro bloco — senão o usuário cria a tela e não vê nada.
  const steps = useMemo(() => getSteps(schema, { keepEmpty: true }), [schema]);

  const stepIndex = useMemo(() => {
    const i = currentStepId ? steps.findIndex((s) => s.id === currentStepId) : -1;
    return i >= 0 ? i : 0;
  }, [steps, currentStepId]);
  const step = steps[stepIndex] ?? null;
  // Mesmo design efetivo do player: a etapa que sobrescreve fundo/cor aparece assim
  // aqui também, senão o canvas mostra um quiz e o visitante vê outro.
  const design = useMemo(
    () => normalizarCoresDoDesign(designDaEtapa(schema.design, step ?? undefined)),
    [schema.design, step],
  );

  /* A natureza da etapa sai da CATEGORIA dos blocos dela, não do tipo: é a
     categoria que já separa captura de resultado na paleta, e manter as duas
     telas na mesma régua evita que a trilha diga uma coisa e a paleta outra. */
  /* Ícone de cada etapa: o do PRIMEIRO bloco dela, igual à lista lateral.
     Vem daqui e não da lib porque é um componente React, e a lib é pura. */
  const iconesDaTrilha = useMemo(() => {
    const mapa: Record<string, React.ComponentType<{ className?: string }>> = {};
    for (const s of steps) {
      const primeiro = s.blockIds.map((bid) => blocks.find((b) => b.id === bid)).find(Boolean);
      const def = primeiro && BLOCK_LIBRARY.find((d) => d.type === primeiro.type);
      if (def) mapa[s.id] = def.icon;
    }
    return mapa;
  }, [steps, blocks]);

  const etapasDaTrilha = useMemo(
    () =>
      steps.map((s, i) =>
        resumirEtapa({
          id: s.id,
          indice: i,
          nome: s.name,
          categorias: s.blockIds
            .map((bid) => blocks.find((b) => b.id === bid))
            .filter((b): b is QuizBlock => !!b)
            .map((b) => BLOCK_LIBRARY.find((d) => d.type === b.type)?.category ?? "conteudo"),
          conversao: conversaoPorEtapa?.get(s.id),
        }),
      ),
    [steps, blocks, conversaoPorEtapa],
  );
  const stepBlocks = useMemo(
    () =>
      step
        ? step.blockIds
            .map((bid) => blocks.find((b) => b.id === bid))
            .filter((b): b is QuizBlock => !!b)
        : [],
    [step, blocks],
  );
  // hover:bg-white/5 fica invisível em fundos claros (Clean Beauty, Mono, Minimal Light,
  // Candy) — escolhe a tinta de hover pelo mesmo teste de luminância do contraste de botão.
  const hoverTintClass =
    getContrastText(design.background) === "#1a1a1a" ? "hover:bg-black/5" : "hover:bg-white/5";

  const medida = DISPOSITIVOS[device];
  /* A moldura precisa caber na área, e a área muda com o painel lateral, com o
     inspetor e com a janela — então é medida, não suposta. */
  const areaRef = useRef<HTMLDivElement | null>(null);
  const molduraRef = useRef<HTMLDivElement | null>(null);
  const [larguraDaArea, setLarguraDaArea] = useState(0);
  const [alturaDoConteudo, setAlturaDoConteudo] = useState(0);

  useLayoutEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    // O recuo muda com o tamanho da tela: lê o que está valendo em vez de supor 24px por lado.
    const medir = () => {
      const s = getComputedStyle(area);
      setLarguraDaArea(area.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight));
    };
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(area);
    return () => obs.disconnect();
  }, []);

  /* Lista VAZIA de propósito: a moldura cresce e encolhe com o conteúdo, e é o
     próprio `ResizeObserver` que avisa. Sem a lista, o observador era criado e
     destruído a cada render — custo por render para medir a mesma coisa. */
  useEffect(() => {
    const moldura = molduraRef.current;
    if (!moldura) return;
    const medir = () => setAlturaDoConteudo(moldura.scrollHeight);
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(moldura);
    return () => obs.disconnect();
  }, []);

  const viewportWidth = larguraQueCabe(medida.largura, larguraDaArea);
  const temDobra = mostrarDobra(alturaDoConteudo, medida.altura);

  const cssVars = useMemo(
    () =>
      ({
        "--q-primary": design.primary,
        "--q-bg": design.background,
        "--q-surface": design.surface,
        "--q-text": design.text,
        "--q-muted": design.muted,
        "--q-radius": `${design.radius}px`,
      }) as React.CSSProperties,
    [design],
  );

  return (
    <div className="w-full h-full flex flex-col overflow-hidden" style={{ background: "#0a0a0a" }}>
      {/* Navegador de etapas: fica FORA do device-frame de propósito. Dentro
          dele, viraria parte da tela simulada e o usuário acharia que o
          visitante vê esses controles. */}
      {compacto ? (
        <NavegadorDeEtapa
          etapas={etapasDaTrilha}
          etapaAtualId={step?.id ?? null}
          onEscolher={(id) => onChangeStep?.(id)}
          onAbrirLista={onAbrirEtapas}
        />
      ) : (
        <TrilhaDeEtapas
          etapas={etapasDaTrilha}
          icones={iconesDaTrilha}
          etapaAtualId={step?.id ?? null}
          onEscolher={(id) => onChangeStep?.(id)}
          onAdicionar={onAdicionarEtapa}
          onExcluir={onDeleteStep}
        />
      )}

      <div ref={areaRef} className="flex min-h-0 flex-1 overflow-auto p-6 max-lg:p-2">
        <div
          ref={molduraRef}
          // m-auto (não items-center/justify-center no pai) centraliza o device-frame
          // quando ele cabe no painel, mas nunca corta o topo/lado quando ele é maior
          // que a área visível — um contêiner com overflow-auto + align/justify-center
          // no pai empurra o início do conteúdo pra fora da rolagem quando o filho
          // excede o tamanho do pai (bug clássico de centralização + overflow).
          className="relative m-auto flex shrink-0 justify-center overflow-hidden rounded-2xl shadow-2xl transition-all"
          style={{
            ...cssVars,
            width: viewportWidth,
            minHeight: compacto ? 560 : 640,
            background: design.background,
            color: design.text,
            fontFamily: design.fontBody,
          }}
        >
          <div className="w-full transition-all" style={{ maxWidth: QUIZ_MAX_WIDTH }}>
            <div className="p-6 border-b" style={{ borderColor: design.surface }}>
              {/* A barra de progresso reflete a etapa aberta: é o que o visitante
                veria nesse ponto do quiz, e não um valor decorativo fixo. */}
              <ProgressBar
                design={design}
                value={steps.length ? (stepIndex + 1) / steps.length : 0.15}
              />
            </div>
            {/* Um droppable POR ETAPA (`canvas-step-<id>`): com uma lista só, os
              índices do arraste eram globais e não batiam com a posição dentro
              da etapa — arrastar no canvas simplesmente não fazia nada. */}
            <Droppable droppableId={step ? `canvas-step-${step.id}` : "canvas"}>
              {(dropProvided, dropSnapshot) => (
                <div
                  ref={dropProvided.innerRef}
                  {...dropProvided.droppableProps}
                  className={`p-8 max-lg:px-3 max-lg:py-4 min-h-[200px] transition-colors ${dropSnapshot.isDraggingOver ? "bg-primary/5" : ""}`}
                >
                  {blocks.length === 0 ? (
                    <div
                      className={`text-center py-20 rounded-xl border-2 border-dashed transition-colors ${
                        dropSnapshot.isDraggingOver
                          ? "border-primary/50 opacity-100"
                          : "opacity-60 border-transparent"
                      }`}
                    >
                      <p className="text-sm mb-4" style={{ color: design.muted }}>
                        Seu quiz ainda não tem nenhum bloco.
                      </p>
                      {onRequestAddBlock ? (
                        <button
                          onClick={onRequestAddBlock}
                          className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold"
                          style={{
                            background: design.primary,
                            color: getContrastText(design.primary),
                          }}
                        >
                          + Adicionar bloco
                        </button>
                      ) : (
                        <p className="text-xs" style={{ color: design.muted }}>
                          Arraste um componente da paleta à esquerda, ou clique nele para adicionar.
                        </p>
                      )}
                    </div>
                  ) : stepBlocks.length === 0 ? (
                    <div
                      className={`text-center py-20 rounded-xl border-2 border-dashed transition-colors ${
                        dropSnapshot.isDraggingOver
                          ? "border-primary/50 opacity-100"
                          : "opacity-60 border-transparent"
                      }`}
                    >
                      <p className="text-sm" style={{ color: design.muted }}>
                        {step?.name || `Etapa ${stepIndex + 1}`} está vazia.
                      </p>
                      {onRequestAddBlock ? (
                        <button
                          onClick={onRequestAddBlock}
                          className="mt-[13px] inline-flex min-h-11 items-center gap-1.5 rounded-lg px-4 text-sm font-semibold"
                          style={{ background: design.primary, color: getContrastText(design.primary) }}
                        >
                          + Adicionar bloco
                        </button>
                      ) : (
                        <p className="mt-1 text-xs" style={{ color: design.muted }}>
                          Escolha um bloco na paleta — ele entra nesta etapa.
                        </p>
                      )}
                    </div>
                  ) : (
                    /* Mesma linha que o player: `flex-wrap` com todo bloco
                       em 100% empilha igual a antes, e quem escolhe uma fração
                       divide a linha. Aqui o espaçamento é zero — cada bloco
                       traz o próprio `p-3` —, então a conta de largura recebe
                       gap 0 e as frações fecham cravadas. */
                    <div className="flex flex-wrap content-start">
                      {stepBlocks.map((b, i) => {
                        return (
                          <Draggable key={b.id} draggableId={b.id} index={i}>
                            {(dragProvided, dragSnapshot) => (
                              <div
                                ref={dragProvided.innerRef}
                                {...dragProvided.draggableProps}
                                onClick={() => onSelectBlock?.(b.id)}
                                className={`group relative cursor-pointer rounded-xl p-3 transition-all ${
                                  activeBlockId === b.id ? "" : hoverTintClass
                                } ${dragSnapshot.isDragging ? "shadow-2xl bg-[var(--q-bg)]" : ""}`}
                                style={{
                                  ...larguraDoBloco(b, device, 0),
                                  ...dragProvided.draggableProps.style,
                                  ...(activeBlockId === b.id
                                    ? { boxShadow: `0 0 0 2px ${design.primary}` }
                                    : {}),
                                }}
                              >
                                {/* Alça de arraste na CALHA, fora da caixa do bloco.

                                    Ela ficava em `left-1 top-1`, DENTRO do `p-3`
                                    do bloco: 28px de alça (4px de margem + 6px de
                                    recuo + 16px de ícone) sobre um conteúdo que
                                    começa aos 12px cobriam 20px do texto. E com
                                    `opacity-40` o estrago era permanente, não só
                                    no hover — a primeira letra do título ficava
                                    tampada o tempo todo.

                                    Abrir recuo no bloco para caber a alça não é
                                    opção: esta prévia existe para mostrar a quebra
                                    de linha e a dobra exatamente como o visitante
                                    vê, e empurrar o conteúdo 28px mudaria as duas.
                                    Então quem sai é a alça. O droppable já tem
                                    `p-8`, e 28px cabem nos 32px de calha com 4px
                                    de folga, sem encostar no conteúdo. */}
                                <div
                                  {...dragProvided.dragHandleProps}
                                  className={`max-lg:hidden absolute -left-8 top-0 z-10 grid h-7 w-7 cursor-grab select-none place-items-center rounded-lg transition-opacity active:cursor-grabbing focus-visible:opacity-100 group-hover:opacity-100 ${
                                    activeBlockId === b.id ? "opacity-100" : "opacity-0"
                                  }`}
                                  style={{ background: design.surface, color: design.muted }}
                                  onClick={(e) => e.stopPropagation()}
                                  title="Arraste para reordenar"
                                  aria-label="Arraste para reordenar este bloco"
                                >
                                  <GripVertical className="h-4 w-4" />
                                </div>
                                {onDeleteBlock && (
                                  /* Lixeira na calha da DIREITA (a alça de arraste ocupa a
                                     esquerda): o droppable tem `p-8`, então cabe sem tocar
                                     no conteúdo. No bloco selecionado fica sempre visível e
                                     em vermelho; nos demais aparece no hover. Antes a única
                                     lixeira morava no painel lateral, e quem olhava para o
                                     canvas não achava como excluir. */
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onDeleteBlock(b.id);
                                    }}
                                    title="Excluir bloco (Delete)"
                                    aria-label="Excluir este bloco"
                                    className={`max-lg:hidden absolute -right-8 top-0 z-10 grid h-7 w-7 place-items-center rounded-lg border transition-opacity focus-visible:opacity-100 group-hover:opacity-100 ${
                                      activeBlockId === b.id ? "opacity-100" : "opacity-0"
                                    } border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive hover:text-destructive-foreground`}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                                {b.showIf?.enabled && (
                                  <>
                                    {/* Em repouso, só um traço na borda: 3px dentro
                                        do recuo de 12px do bloco, então não encosta
                                        no texto. O selo escrito cobria o canto
                                        superior direito do conteúdo de forma
                                        permanente; agora ele aparece na calha de
                                        cima, no hover, onde não tapa nada. */}
                                    <span
                                      className="pointer-events-none absolute inset-y-2 left-0 w-[3px] rounded-full"
                                      style={{ background: "var(--aviso)" }}
                                      aria-hidden
                                    />
                                    <span className="sr-only">
                                      Bloco condicional: só aparece quando a condição configurada
                                      for verdadeira
                                    </span>
                                    <span
                                      className="pointer-events-none absolute -top-6 left-0 z-10 flex items-center gap-1 rounded-full border border-[var(--aviso-borda)] bg-[var(--aviso-suave)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[var(--aviso)] opacity-0 transition-opacity group-hover:opacity-100"
                                      aria-hidden
                                    >
                                      <Eye className="h-2.5 w-2.5" /> condicional
                                    </span>
                                  </>
                                )}
                                {/* Estilo do bloco (abas Layout/Aparência) num
                                      embrulho: sem ele cada bloco teria que
                                      aplicar margem e cor por conta própria, e
                                      37 tipos divergiriam em uma semana. */}
                                <div className={classesDoBloco(b)} style={resolveBlockStyle(b)}>
                                  <BlockRenderer
                                    block={b}
                                    design={designDoBloco(design, b)}
                                    allBlocks={blocks}
                                    device={device}
                                  />
                                </div>
                              </div>
                            )}
                          </Draggable>
                        );
                      })}
                    </div>
                  )}
                  {dropProvided.placeholder}
                </div>
              )}
            </Droppable>
          </div>

          {/* Marca da dobra.
              O que o visitante vê ANTES de rolar é a pergunta que decide a
              conversão de um quiz, e era justamente o que a prévia não
              contava: medido em 07/10, a etapa 1 tem 1454px de conteúdo numa
              tela de celular de 844px — dois terços do que foi escrito só
              existem para quem rolar. A linha diz onde isso começa. */}
          {temDobra && (
            <div
              className="pointer-events-none absolute inset-x-0 z-10 flex items-center gap-2"
              style={{ top: medida.altura }}
              aria-hidden
            >
              <span className="h-px flex-1" style={{ background: withAlpha(design.text, 0.35) }} />
              <span
                className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                /* Medido na tela: com o texto a 65% de alfa o rótulo dava
                   3,82:1 sobre o próprio chip — abaixo do piso de 4,5:1 para
                   10px. A tinta do tema em cheio resolve; quem segura o peso
                   visual é o chip, não o apagamento da letra. */
                style={{
                  background: withAlpha(design.text, 0.12),
                  color: design.text,
                }}
              >
                dobra do {medida.rotulo}
              </span>
              <span className="h-px w-4" style={{ background: withAlpha(design.text, 0.35) }} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ProgressBar({ design, value }: { design: QuizDesign; value: number }) {
  if (design.progressStyle === "none") return null;
  if (design.progressStyle === "dots") {
    return (
      <div className="flex gap-2 justify-center">
        {[0, 1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-2 w-2 rounded-full"
            style={{ background: i / 5 < value ? design.primary : design.surface }}
          />
        ))}
      </div>
    );
  }
  if (design.progressStyle === "steps") {
    return (
      <div className="flex gap-1">
        {[0, 1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-1 flex-1 rounded-full"
            style={{ background: i / 5 < value ? design.primary : design.surface }}
          />
        ))}
      </div>
    );
  }
  return (
    <div className="h-1.5 rounded-full overflow-hidden" style={{ background: design.surface }}>
      <div
        className="h-full transition-all"
        style={{ width: `${value * 100}%`, background: design.primary }}
      />
    </div>
  );
}

function Btn({
  design,
  children,
  textStyle,
}: {
  design: QuizDesign;
  children: React.ReactNode;
  textStyle?: React.CSSProperties;
}) {
  const { style, className } = getButtonStyle(design);
  return (
    <button
      className={`px-6 py-3 font-semibold transition-all text-sm${className ? ` ${className}` : ""}`}
      style={{ ...style, ...textStyle }}
    >
      {children}
    </button>
  );
}

export function BlockRenderer({
  block,
  design,
  allBlocks,
  device = "desktop",
}: {
  block: QuizBlock;
  design: QuizDesign;
  allBlocks?: QuizBlock[];
  device?: Breakpoint;
}) {
  /* "(sem título)" é um RECADO DE EDIÇÃO, não conteúdo: avisa que o bloco tem
     um slot de título vazio. Só vale onde o título é esperado. Nos blocos em
     que ele é opcional — Alerta, e os atômicos — o canvas estaria mostrando um
     texto que o publicado não mostra, que é a divergência que esta tela já
     cometeu antes. Daí o `tituloCru`. */
  const tituloCru = block.title;
  const title = tituloCru || "(sem título)";
  const sub = block.subtitle;

  // Mesmo <RichText> do player — o canvas não pode ter renderizador próprio,
  // senão formatar aqui e ver outra coisa lá vira questão de tempo.
  const heading = (
    <div className="space-y-2">
      {/* O título só entra se existir. Sem esta guarda um bloco sem título
          deixava um vão do tamanho de uma linha — e o PLAYER já fazia a
          guarda, então canvas e publicado divergiam em altura. */}
      {(block.titleRich || title) && (
        <RichText
          doc={block.titleRich}
          fallback={title}
          className="quiz-rich text-2xl font-bold leading-tight"
          style={resolveTextStyle(block, "title", {
            color: design.text,
            fontFamily: design.fontHeading,
          })}
        />
      )}
      {(block.subtitleRich || sub) && (
        <RichText
          doc={block.subtitleRich}
          fallback={sub}
          className="quiz-rich text-sm"
          style={resolveTextStyle(block, "subtitle", { color: design.muted })}
        />
      )}
    </div>
  );

  const opts = block.options ?? [];

  switch (block.type) {
    /* Atômicos: cada um desenha UMA coisa. É o que permite montar a tela na
       ordem que se quer, em vez de aceitar o arranjo embutido nos compostos. */
    case "heading":
      return (
        <RichText
          doc={block.titleRich}
          fallback={title}
          className="quiz-rich text-2xl font-bold leading-tight"
          style={resolveTextStyle(block, "title", {
            color: design.text,
            fontFamily: design.fontHeading,
          })}
        />
      );
    case "alert": {
      const a = estiloDoAlerta(block.alertVariant as never, design);
      return (
        <div
          className="flex items-start gap-2.5 rounded-xl border p-3"
          style={{ background: a.fundo, borderColor: a.borda, color: a.texto }}
          role="note"
        >
          <span
            aria-hidden
            className="mt-0.5 h-4 w-1 shrink-0 rounded-full"
            style={{ background: a.destaque }}
          />
          <div className="min-w-0 flex-1 space-y-1">
            {(block.titleRich || tituloCru) && (
              <RichText
                doc={block.titleRich}
                fallback={tituloCru}
                className="quiz-rich text-sm font-semibold"
                style={resolveTextStyle(block, "title", { color: a.texto })}
              />
            )}
            <RichText
              doc={block.subtitleRich}
              fallback={sub}
              className="quiz-rich text-sm leading-relaxed"
              style={resolveTextStyle(block, "subtitle", { color: a.texto })}
            />
          </div>
        </div>
      );
    }
    case "paragraph":
      return (
        <RichText
          doc={block.subtitleRich}
          fallback={sub}
          className="quiz-rich text-sm leading-relaxed"
          style={resolveTextStyle(block, "subtitle", { color: design.muted })}
        />
      );
    case "button":
      return (
        <Btn design={design} textStyle={resolveTextStyle(block, "button")}>
          {block.ctaLabel || "Continuar"}
        </Btn>
      );
    case "intro":
      return (
        <div className="text-center space-y-6 py-8">
          {block.imageUrl && (
            <img
              src={block.imageUrl}
              alt={block.title || "Imagem de destaque"}
              className="mx-auto w-full max-h-72 object-cover rounded-xl"
            />
          )}
          <RichText
            doc={block.titleRich}
            fallback={title}
            className="quiz-rich text-[1.75rem] leading-[1.15] tracking-[-0.02em] font-bold text-balance sm:text-4xl sm:leading-[1.1] max-w-[18ch] sm:max-w-none mx-auto"
            style={resolveTextStyle(block, "title", {
              color: design.text,
              fontFamily: design.fontHeading,
            })}
          />
          {(block.subtitleRich || sub) && (
            <RichText
              doc={block.subtitleRich}
              fallback={sub}
              className="quiz-rich text-[1.0625rem] leading-relaxed max-w-[38ch] mx-auto text-pretty"
              style={resolveTextStyle(block, "subtitle", { color: design.muted })}
            />
          )}
          <Btn design={design} textStyle={resolveTextStyle(block, "button")}>
            {block.ctaLabel || "Começar"}
          </Btn>
        </div>
      );
    case "single-choice":
    case "multi-choice":
      return (
        <div className="space-y-5">
          {heading}
          <div className="space-y-2">
            {opts.map((o) => {
              // Espelha o OptionCard do player: contorno fino, indicador de
              // forma (círculo = uma, quadrado = várias) e realce ao marcar.
              const marcado = !!o.preselected;
              const varias = block.type === "multi-choice";
              return (
                <button
                  key={o.id}
                  className="w-full flex items-center gap-3 text-left px-4 py-3 border transition-all hover:-translate-y-px"
                  style={{
                    borderRadius: design.radius,
                    borderColor: marcado ? design.primary : withAlpha(design.text, 0.12),
                    borderWidth: marcado ? 2 : 1,
                    color: design.text,
                    background: marcado ? withAlpha(design.primary, 0.06) : design.surface,
                    boxShadow: marcado
                      ? `0 0 0 1px ${withAlpha(design.primary, 0.25)}`
                      : "0 1px 2px rgb(0 0 0 / 0.04)",
                  }}
                >
                  <span
                    aria-hidden
                    className="shrink-0 grid place-items-center"
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: varias ? 6 : 999,
                      border: `2px solid ${marcado ? design.primary : withAlpha(design.text, 0.25)}`,
                      background: marcado ? design.primary : "transparent",
                    }}
                  >
                    {marcado &&
                      (varias ? (
                        <Check
                          className="h-3 w-3"
                          strokeWidth={3}
                          style={{ color: getContrastText(design.primary) }}
                        />
                      ) : (
                        <span
                          className="block"
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: 999,
                            background: getContrastText(design.primary),
                          }}
                        />
                      ))}
                  </span>
                  {o.imageUrl ? (
                    <img
                      src={o.imageUrl}
                      alt=""
                      className="h-8 w-8 rounded object-cover shrink-0"
                    />
                  ) : o.emoji ? (
                    <span className="shrink-0">{o.emoji}</span>
                  ) : null}
                  <span className="min-w-0 flex-1" style={resolveTextStyle(block, "options")}>
                    {parseRichText(o.label)}
                  </span>
                </button>
              );
            })}
            {opts.length === 0 && (
              <p className="text-xs opacity-60" style={{ color: design.muted }}>
                Nenhuma opção — adicione no inspetor.
              </p>
            )}
          </div>
          {/* Espelha o player: sem autoavançar, a escolha só segue pelo botão. */}
          {block.autoAdvance === false && (
            <div className="mt-5">
              <Btn design={design} textStyle={resolveTextStyle(block, "button")}>
                {block.ctaLabel || "Continuar"}
              </Btn>
            </div>
          )}
        </div>
      );
    case "short-text":
    case "email":
    case "phone":
      return (
        <div className="space-y-5">
          {heading}
          <input
            placeholder={block.placeholder || "Digite sua resposta..."}
            className="w-full px-4 py-3 outline-none"
            style={{
              borderRadius: design.radius,
              background: design.surface,
              color: design.text,
              border: `1px solid ${withAlpha(design.text, 0.14)}`,
            }}
          />
          <Btn design={design} textStyle={resolveTextStyle(block, "button")}>
            {block.ctaLabel || "Continuar"}
          </Btn>
        </div>
      );
    case "long-text":
      return (
        <div className="space-y-5">
          {heading}
          <textarea
            rows={4}
            placeholder={block.placeholder || "Digite sua resposta..."}
            className="w-full px-4 py-3 outline-none resize-none"
            style={{ borderRadius: design.radius, background: design.surface, color: design.text }}
          />
          <Btn design={design} textStyle={resolveTextStyle(block, "button")}>
            {block.ctaLabel || "Continuar"}
          </Btn>
        </div>
      );
    case "rating": {
      const max = block.maxRating ?? 5;
      return (
        <div className="space-y-5">
          {heading}
          <div className="flex gap-2 justify-center">
            {Array.from({ length: max }).map((_, i) => (
              <div
                key={i}
                className="h-12 w-12 flex items-center justify-center text-xl font-bold"
                style={{
                  borderRadius: design.radius,
                  background: design.surface,
                  color: design.text,
                }}
              >
                {i + 1}
              </div>
            ))}
          </div>
        </div>
      );
    }
    case "cta":
      return (
        <div className="text-center space-y-4 py-6">
          {heading}
          <Btn design={design} textStyle={resolveTextStyle(block, "button")}>
            {block.ctaLabel || "Quero saber mais"}
          </Btn>
        </div>
      );
    case "result":
      return (
        <div className="space-y-4 text-center py-6">
          <div
            className="inline-block px-3 py-1 text-xs font-semibold rounded-full"
            style={{ background: design.primary, color: getContrastText(design.primary) }}
          >
            ✨ Resultado pronto
          </div>
          <h2
            className="text-3xl font-bold"
            style={{ color: design.text, fontFamily: design.fontHeading }}
          >
            {block.resultTitle || title}
          </h2>
          {/* Mesma troca do player: sem isto o autor formatava no inspetor e
              não via o resultado nem na própria prévia. */}
          <RichText
            doc={block.resultBodyRich}
            fallback={block.resultBody || sub || "Personalize este resultado no inspetor."}
            className="quiz-rich text-sm max-w-md mx-auto"
            style={{ color: design.muted }}
          />
          <Btn design={design} textStyle={resolveTextStyle(block, "button")}>
            {block.ctaLabel || "Continuar"}
          </Btn>
        </div>
      );
    case "video": {
      const embed = block.mediaUrl ? getVideoEmbed(block.mediaUrl, block.mediaProvider) : null;
      return (
        <div className="space-y-4">
          {(block.title || sub) && heading}
          <div
            className="relative w-full aspect-video overflow-hidden bg-black"
            style={{ borderRadius: design.radius }}
          >
            {embed?.kind === "iframe" ? (
              <iframe src={embed.src} className="w-full h-full" allowFullScreen title="video" />
            ) : embed?.kind === "arquivo" ? (
              <video
                src={embed.src}
                controls
                poster={block.posterUrl}
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                className="w-full h-full flex items-center justify-center text-xs opacity-60"
                style={{ color: design.muted }}
              >
                Cole a URL do vídeo no inspetor
              </div>
            )}
          </div>
        </div>
      );
    }
    /* Os nove abaixo existiam só no player: no construtor caíam no `default`
       e apareciam como um título solto. Os ajudantes são os MESMOS de lá —
       `blocosDeConteudo` —, para os dois lados não divergirem de novo. */
    case "grid":
    case "cards":
      return (
        <div className="space-y-4">
          {heading}
          <ItensDeConteudo block={block} design={design} cartao={block.type === "cards"} />
        </div>
      );

    case "summary":
      /* No canvas o resumo vem vazio: não há respostas em tempo de edição.
         Em vez do nada que o player mostra, uma linha de exemplo — senão o
         autor acha que o bloco está quebrado. */
      return (
        <div className="space-y-4">
          {heading}
          <SumarioDasRespostas
            block={block}
            design={design}
            resumo={[
              {
                blockId: "exemplo",
                pergunta: "Exemplo de pergunta",
                resposta: "Resposta do visitante",
              },
            ]}
          />
        </div>
      );

    case "social":
      return <RedesSociais block={block} design={design} />;

    case "indicator":
      return (
        <div className="flex" style={justificarPeloAlinhamento(block)}>
          <span
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold"
            style={{
              borderRadius: 999,
              background: withAlpha(design.primary, 0.12),
              color: design.primary,
            }}
          >
            {block.emoji && <span aria-hidden>{block.emoji}</span>}
            {block.textoDoIndicador ?? ""}
          </span>
        </div>
      );

    case "arrow": {
      const giro = { baixo: 0, cima: 180, direita: 270, esquerda: 90 }[
        block.direcaoDaSeta ?? "baixo"
      ];
      return (
        <div className="flex" style={justificarPeloAlinhamento(block)} aria-hidden>
          <span className="quiz-seta-deriva inline-flex">
            <ArrowDown
              style={{
                width: block.tamanhoDoSimbolo ?? 32,
                height: block.tamanhoDoSimbolo ?? 32,
                color: design.primary,
                transform: `rotate(${giro}deg)`,
              }}
            />
          </span>
        </div>
      );
    }

    case "emoji":
      return (
        <div
          className="text-center leading-none"
          style={{ fontSize: block.tamanhoDoSimbolo ?? 56 }}
          aria-hidden
        >
          {block.emoji || "🎯"}
        </div>
      );

    case "brand": {
      if (!block.marcaUrl) {
        return (
          <div className="text-center text-xs" style={{ color: design.muted }}>
            Cole a URL do logo no inspetor
          </div>
        );
      }
      return (
        <div className="flex" style={justificarPeloAlinhamento(block)}>
          <img
            src={block.marcaUrl}
            alt=""
            className="h-auto object-contain"
            style={{ width: block.marcaLargura ?? 140 }}
          />
        </div>
      );
    }

    case "scheduling":
      return (
        <div className="space-y-4">
          {heading}
          <SchedulingField block={block} design={design} value={{}} onChange={() => {}} />
        </div>
      );

    case "video-answer":
      /* O canvas mostra a MOLDURA, não a gravação: pedir a câmera do autor
         toda vez que ele seleciona o bloco seria invasivo e inútil — quem
         grava é o visitante. */
      return (
        <div className="space-y-4">
          {heading}
          <div
            className="flex flex-col items-center justify-center gap-2 px-6 text-center"
            style={{
              aspectRatio: "3 / 4",
              borderRadius: design.radius,
              background: withAlpha(design.text, 0.06),
              color: design.muted,
            }}
          >
            <Video className="h-8 w-8" />
            <p className="text-xs">O visitante grava aqui — até 60 segundos</p>
          </div>
        </div>
      );

    case "audio":
      return (
        <div className="space-y-4">
          {heading}
          {block.mediaUrl ? (
            <AudioPlayer
              src={block.mediaUrl}
              estilo={block.audioStyle as never}
              nome={block.subtitle}
              fotoUrl={block.imageUrl}
              design={design}
            />
          ) : (
            <div className="text-xs opacity-60" style={{ color: design.muted }}>
              Cole a URL do áudio no inspetor
            </div>
          )}
        </div>
      );
    case "image":
      return (
        <div className="space-y-3">
          {(block.title || sub) && heading}
          {block.mediaUrl && (
            <img
              src={block.mediaUrl}
              alt={block.title || "Imagem"}
              className="w-full object-cover"
              style={{ borderRadius: design.radius }}
            />
          )}
        </div>
      );
    case "before-after":
      return (
        <div className="space-y-4">
          {heading}
          <BeforeAfterSlider
            beforeUrl={block.beforeUrl ?? ""}
            afterUrl={block.afterUrl ?? ""}
            radius={design.radius}
          />
        </div>
      );
    case "testimonial":
      return (
        <div
          className="p-6 space-y-4"
          style={{ background: design.surface, borderRadius: design.radius }}
        >
          <RichText
            doc={block.titleRich}
            fallback={title}
            className="quiz-rich text-lg italic leading-relaxed"
            style={resolveTextStyle(block, "title", { color: design.text })}
          />
          <div className="flex items-center gap-3">
            {block.testimonialAvatar && (
              <img
                src={block.testimonialAvatar}
                alt={block.testimonialAuthor || "Depoimento"}
                className="h-10 w-10 rounded-full object-cover"
              />
            )}
            <div>
              <div className="text-sm font-semibold" style={{ color: design.text }}>
                {block.testimonialAuthor}
              </div>
              {block.testimonialRole && (
                <div className="text-xs" style={{ color: design.muted }}>
                  {block.testimonialRole}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    case "countdown":
      return (
        <div className="space-y-3 text-center">
          {(block.titleRich || title) && (
            <RichText
              doc={block.titleRich}
              fallback={title}
              className="quiz-rich text-lg font-semibold"
              style={resolveTextStyle(block, "title", { color: design.text })}
            />
          )}
          {/* O canvas não aplica o "Mostrar após": senão o autor configura 10
              segundos e o bloco some da tela em que ele está editando. */}
          <CountdownTimer
            endsAt={block.countdownEndsAt}
            minutes={block.countdownMinutes ?? 15}
            color={design.primary}
          />
        </div>
      );
    case "divider":
      return (
        <div className="py-6">
          <div className="h-px w-full" style={{ background: design.surface }} />
        </div>
      );

    case "spacer":
      return <div style={{ height: block.spacerHeight ?? 32 }} />;

    case "container": {
      const children = (block.childBlockIds ?? [])
        .map((id) => (allBlocks ?? []).find((b) => b.id === id))
        .filter((b): b is QuizBlock => !!b);
      const layout = resolveContainerLayout(block, device);
      const isGrid = layout.layoutMode === "grid";
      const layoutStyle: React.CSSProperties = isGrid
        ? {
            display: "grid",
            gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
            gap: layout.gap,
          }
        : {
            display: "flex",
            flexWrap: "wrap",
            gap: layout.gap,
            alignItems: CONTAINER_ALIGN_CSS[layout.align],
            justifyContent: CONTAINER_JUSTIFY_CSS[layout.justify],
          };
      return (
        <div style={layoutStyle}>
          {children.length === 0 ? (
            <div
              className="w-full rounded-lg border border-dashed py-6 text-center text-xs"
              style={{ borderColor: design.muted, color: design.muted }}
            >
              Container vazio
            </div>
          ) : (
            children.map((child) => (
              <div
                key={child.id}
                className={`h-full overflow-hidden flex flex-col justify-center ${isGrid ? "" : "flex-1 min-w-[120px]"}`}
                style={{ background: design.surface, borderRadius: design.radius, padding: 16 }}
              >
                <BlockRenderer
                  block={child}
                  design={design}
                  allBlocks={allBlocks}
                  device={device}
                />
              </div>
            ))
          )}
        </div>
      );
    }

    case "argument":
      // Espelha o player: aviso discreto, não uma segunda pergunta.
      return (
        <div
          className="flex gap-3.5 items-start px-4 py-4"
          style={{
            borderRadius: design.radius,
            background: withAlpha(design.primary, 0.05),
            border: `1px solid ${withAlpha(design.primary, 0.14)}`,
          }}
        >
          <div
            className="h-9 w-9 shrink-0 rounded-full flex items-center justify-center"
            style={{ background: withAlpha(design.primary, 0.14) }}
          >
            <Sparkles className="h-4 w-4" style={{ color: design.primary }} />
          </div>
          <div className="space-y-1.5 min-w-0">
            <RichText
              doc={block.titleRich}
              fallback={title}
              className="quiz-rich text-base font-semibold leading-snug"
              style={resolveTextStyle(block, "title", {
                color: design.text,
                fontFamily: design.fontHeading,
              })}
            />
            {(block.subtitleRich || sub) && (
              <RichText
                doc={block.subtitleRich}
                fallback={sub}
                className="quiz-rich text-sm"
                style={resolveTextStyle(block, "subtitle", { color: design.muted })}
              />
            )}
          </div>
        </div>
      );

    case "argument-progress": {
      const pct = block.progressValue ?? 50;
      return (
        <div className="space-y-4">
          {heading}
          <div className="h-2 rounded-full overflow-hidden" style={{ background: design.surface }}>
            <div
              className="h-full transition-all"
              style={{ width: `${pct}%`, background: design.primary }}
            />
          </div>
        </div>
      );
    }

    case "level": {
      /* No canvas não há respostas ainda, então a fórmula é avaliada com escopo
         vazio: dá pra ver se ela é válida, e o número real só aparece quando o
         visitante responde. Fórmula inválida cai no valor do slider. */
      const pct = evaluatePercent(block.meterFormula, {}) ?? block.progressValue ?? 50;
      const captions = (block.meterCaptions ?? []).filter((c) => c.trim());
      return (
        <div className="space-y-4">
          {heading}
          <div>
            <div
              className="flex items-center justify-between text-sm font-semibold"
              style={{ color: design.text }}
            >
              <span>{block.levelLabel ?? ""}</span>
              <span className="tabular-nums">{pct}%</span>
            </div>
            <div
              className="mt-2 h-3 rounded-full overflow-hidden"
              style={{ background: design.surface }}
            >
              <div
                className="h-full transition-all"
                style={{ width: `${pct}%`, background: design.primary }}
              />
            </div>
            {captions.length > 0 && (
              <div
                className="mt-2 grid gap-1 text-[10px]"
                style={{
                  gridTemplateColumns: `repeat(${captions.length}, minmax(0, 1fr))`,
                  color: design.muted,
                }}
              >
                {captions.map((c, i) => (
                  <span
                    key={i}
                    className="truncate"
                    style={{
                      textAlign: i === 0 ? "left" : i === captions.length - 1 ? "right" : "center",
                    }}
                    title={c}
                  >
                    {c}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    }

    case "loading":
      return (
        <div className="space-y-4 text-center py-6">
          <Hourglass className="h-8 w-8 mx-auto animate-pulse" style={{ color: design.primary }} />
          {heading}
          <div className="space-y-2 text-left max-w-xs mx-auto">
            {(block.loadingSteps ?? []).map((step, i) => (
              <div
                key={i}
                className="flex items-center gap-2 text-sm"
                style={{ color: design.muted }}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: design.primary }} />
                {step}
              </div>
            ))}
          </div>
        </div>
      );

    case "notification":
      return (
        <div
          className="flex gap-3 items-start p-4 rounded-xl"
          style={{ background: design.surface }}
        >
          <div
            className="h-9 w-9 shrink-0 rounded-full flex items-center justify-center"
            style={{ background: design.primary + "22" }}
          >
            <Bell className="h-4 w-4" style={{ color: design.primary }} />
          </div>
          {heading}
        </div>
      );

    case "faq":
      return (
        <div className="space-y-4">
          {heading}
          <div className="space-y-2">
            {(block.faqItems ?? []).map((item) => (
              <div key={item.id} className="p-3 rounded-lg" style={{ background: design.surface }}>
                <div className="text-sm font-semibold" style={{ color: design.text }}>
                  {item.question}
                </div>
                <div className="text-xs mt-1" style={{ color: design.muted }}>
                  {item.answer}
                </div>
              </div>
            ))}
          </div>
        </div>
      );

    case "form": {
      const ff = block.formFields ?? { name: true, email: true, phone: true };
      return (
        <div className="space-y-3">
          {heading}
          {ff.name && <FormFieldPreview design={design} label="Nome" />}
          {ff.email && <FormFieldPreview design={design} label="E-mail" />}
          {ff.phone && (
            <FormFieldPreview design={design} label={placeholderDoTelefone(block.formFields)} />
          )}
          <Btn design={design} textStyle={resolveTextStyle(block, "button")}>
            {block.ctaLabel || "Enviar"}
          </Btn>
        </div>
      );
    }

    case "weight":
    case "height": {
      // Mockup estático da régua (a versão interativa de arrastar vive só no Player
      // real — aqui, dentro do canvas com drag-and-drop de blocos, evita disputar o
      // gesto de arraste com a biblioteca de reordenação).
      const isWeight = block.type === "weight";
      const sliderMin = block.sliderMin ?? (isWeight ? 30 : 100);
      const sliderMax = block.sliderMax ?? (isWeight ? 200 : 250);
      const sliderVal = block.sliderDefaultValue ?? (isWeight ? 70 : 170);
      const unit = isWeight ? "kg" : "cm";
      return (
        <div className="space-y-3">
          {heading}
          <div className="text-center">
            <span
              className="text-4xl font-bold"
              style={{ color: design.text, fontFamily: design.fontHeading }}
            >
              {sliderVal}
            </span>
            <span className="text-base ml-1 opacity-60" style={{ color: design.muted }}>
              {unit}
            </span>
          </div>
          <div
            className="h-12 rounded-xl flex items-center justify-between px-4 text-xs"
            style={{ background: design.surface, color: design.muted }}
          >
            <span>{sliderMin}</span>
            <div
              className="flex-1 mx-3 h-1 rounded-full"
              style={{ background: design.primary + "33" }}
            />
            <span>{sliderMax}</span>
          </div>
        </div>
      );
    }

    case "pricing":
      return (
        <div
          className="p-6 rounded-xl space-y-4 text-center"
          style={{ background: design.surface }}
        >
          <RichText
            doc={block.titleRich}
            fallback={title}
            className="quiz-rich text-sm font-semibold"
            style={{ color: design.text, fontFamily: design.fontHeading }}
          />
          <div className="flex items-end justify-center gap-1.5">
            <span
              className="text-3xl font-bold"
              style={{ color: design.primary, fontFamily: design.fontHeading }}
            >
              {block.pricingPrice ?? "R$ 0"}
            </span>
            <span className="text-sm" style={{ color: design.muted }}>
              {block.pricingPeriod}
            </span>
          </div>
          {block.pricingOriginalPrice && (
            <div className="text-xs line-through" style={{ color: design.muted }}>
              {block.pricingOriginalPrice}
            </div>
          )}
          <div className="space-y-1.5 text-left max-w-xs mx-auto">
            {(block.pricingFeatures ?? []).map((f, i) => (
              <div
                key={i}
                className="flex items-center gap-2 text-xs"
                style={{ color: design.text }}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: design.primary }} />
                {f}
              </div>
            ))}
          </div>
          <Btn design={design} textStyle={resolveTextStyle(block, "button")}>
            {block.ctaLabel || "Quero essa oferta"}
          </Btn>
        </div>
      );

    case "reveal":
      return (
        <div className="text-center space-y-4 py-4">
          {heading}
          <div
            className="border-2 border-dashed rounded-xl p-8"
            style={{ borderColor: design.primary, color: design.muted }}
          >
            <Gift className="h-6 w-6 mx-auto mb-2" style={{ color: design.primary }} />
            {block.revealLabel || "Revelar prêmio"}
          </div>
        </div>
      );

    case "ios-notification":
      return (
        <div
          className="p-3 rounded-2xl flex gap-3 items-start shadow-lg"
          style={{ background: design.surface }}
        >
          <div
            className="h-9 w-9 rounded-xl shrink-0 flex items-center justify-center"
            style={{ background: design.primary }}
          >
            <BellRing className="h-4 w-4 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold" style={{ color: design.muted }}>
                {block.notificationApp ?? "App"}
              </span>
              <span className="text-[10px]" style={{ color: design.muted }}>
                {block.notificationTime ?? "agora"}
              </span>
            </div>
            <RichText
              doc={block.titleRich}
              fallback={title}
              className="quiz-rich text-sm font-semibold"
              style={resolveTextStyle(block, "title", { color: design.text })}
            />
            {(block.subtitleRich || sub) && (
              <RichText
                doc={block.subtitleRich}
                fallback={sub}
                className="quiz-rich text-xs"
                style={resolveTextStyle(block, "subtitle", { color: design.muted })}
              />
            )}
          </div>
        </div>
      );

    case "audio-call":
      return (
        <div className="space-y-4 text-center py-2">
          <div className="relative mx-auto flex h-16 w-16 items-center justify-center">
            <span
              className="absolute inset-0 rounded-full"
              style={{ background: `${design.primary}22` }}
            />
            {block.imageUrl ? (
              <img
                src={block.imageUrl}
                alt={title}
                className="relative h-14 w-14 rounded-full object-cover"
              />
            ) : (
              <div
                className="relative flex h-14 w-14 items-center justify-center rounded-full"
                style={{ background: design.primary }}
              >
                <PhoneCall className="h-6 w-6" style={{ color: getContrastText(design.primary) }} />
              </div>
            )}
          </div>
          <div>
            <RichText
              doc={block.titleRich}
              fallback={title}
              className="quiz-rich text-base font-bold"
              style={resolveTextStyle(block, "title", {
                color: design.text,
                fontFamily: design.fontHeading,
              })}
            />
            <div
              className="inline-flex items-baseline gap-1 text-xs"
              style={resolveTextStyle(block, "subtitle", { color: design.muted })}
            >
              <RichText
                doc={block.subtitleRich}
                fallback={sub || "Chamada de voz"}
                className="quiz-rich"
              />
              <span>· {block.audioCallDuration ?? "00:00"}</span>
            </div>
          </div>
        </div>
      );

    case "carousel":
      return (
        <div className="space-y-3">
          {heading}
          <div className="flex gap-2 overflow-x-auto">
            {(block.carouselImages ?? []).map((url, i) => (
              <img
                key={i}
                src={url}
                alt={block.title ? `${block.title} — imagem ${i + 1}` : `Imagem ${i + 1}`}
                className="h-32 w-44 shrink-0 object-cover"
                style={{ borderRadius: design.radius }}
              />
            ))}
          </div>
        </div>
      );

    case "comparison":
      return (
        <div className="space-y-4">
          {heading}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-lg space-y-1.5" style={{ background: design.surface }}>
              <div className="text-xs font-semibold mb-1" style={{ color: design.muted }}>
                {block.comparisonLeftLabel}
              </div>
              {(block.comparisonLeftItems ?? []).map((item, i) => (
                <div
                  key={i}
                  className="flex items-center gap-1.5 text-xs"
                  style={{ color: design.text }}
                >
                  <X className="h-3 w-3 shrink-0 text-destructive" /> {item}
                </div>
              ))}
            </div>
            <div
              className="p-3 rounded-lg space-y-1.5"
              style={{ background: design.primary + "15" }}
            >
              <div className="text-xs font-semibold mb-1" style={{ color: design.primary }}>
                {block.comparisonRightLabel}
              </div>
              {(block.comparisonRightItems ?? []).map((item, i) => (
                <div
                  key={i}
                  className="flex items-center gap-1.5 text-xs"
                  style={{ color: design.text }}
                >
                  <CheckCircle2 className="h-3 w-3 shrink-0" style={{ color: design.primary }} />{" "}
                  {item}
                </div>
              ))}
            </div>
          </div>
        </div>
      );

    case "chart": {
      const points = block.chartData ?? [];
      const max = Math.max(1, ...points.map((p) => p.value));
      return (
        <div className="space-y-4">
          {heading}
          <div className="flex items-end gap-4 h-32">
            {points.map((p) => (
              <div
                key={p.id}
                className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full"
              >
                <span className="text-xs font-semibold" style={{ color: design.text }}>
                  {p.value}
                </span>
                <div
                  className="w-full rounded-t-md transition-all"
                  style={{ height: `${(p.value / max) * 100}%`, background: design.primary }}
                />
                <span className="text-[10px]" style={{ color: design.muted }}>
                  {p.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case "custom":
      return <HtmlIsolado html={block.customHtml ?? ""} cor={design.text} fonte={design.fontBody} />;

    default:
      return heading;
  }
}

function FormFieldPreview({
  design,
  label,
  suffix,
}: {
  design: QuizDesign;
  label: string;
  suffix?: string;
}) {
  return (
    <div
      className="w-full px-4 py-3 flex items-center justify-between text-sm"
      style={{
        borderRadius: design.radius,
        background: design.surface,
        color: design.muted,
        border: `1px solid ${withAlpha(design.text, 0.14)}`,
      }}
    >
      {label}
      {suffix && <span className="text-xs">{suffix}</span>}
    </div>
  );
}
