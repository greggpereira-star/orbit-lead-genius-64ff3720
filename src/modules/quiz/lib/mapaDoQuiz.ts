/**
 * O funil como lista, para o celular.
 *
 * O fluxograma desenha as telas lado a lado: numa tela de 390px ele assentava em poucos por cento
 * de zoom e nada era legível. Em lista, a ordem é a rolagem e cada salto é uma linha escrita.
 * Os dados são os mesmos do diagrama: opções com `jumpToBlockId` e `logicRules`.
 */
import type { QuizBlock, QuizSchema, QuizStep } from "../types";
import type { OrigemDoSalto } from "./edicaoDeSalto";
import { resumirCondicao } from "./rotuloDaCondicao";
import { findStepIndexForBlock, getSteps } from "./steps";
import { resumirEtapa, type ResumoDaEtapa } from "./trilhaDeEtapas";

export interface SaltoDoMapa {
  chave: string;
  origem: OrigemDoSalto;
  /** "Se escolher X" ou "Se ≥ 10". */
  condicao: string;
  /** `null` quando o destino gravado não existe mais. */
  destino: { numero: number; nome: string } | null;
}

export interface EtapaDoMapa {
  step: QuizStep;
  resumo: ResumoDaEtapa;
  blocos: QuizBlock[];
  saltos: SaltoDoMapa[];
}

export function montarMapaDoQuiz(
  schema: QuizSchema,
  categoriaDoBloco: (tipo: QuizBlock["type"]) => string,
): EtapaDoMapa[] {
  // `keepEmpty`: etapa criada e ainda vazia é tela de montagem e precisa aparecer.
  const steps = getSteps(schema, { keepEmpty: true });
  const porId = new Map(schema.blocks.map((b) => [b.id, b]));
  const resumos = steps.map((s, i) =>
    resumirEtapa({
      id: s.id,
      indice: i,
      nome: s.name,
      categorias: s.blockIds
        .map((id) => porId.get(id))
        .filter((b): b is QuizBlock => !!b)
        .map((b) => categoriaDoBloco(b.type)),
    }),
  );

  return steps.map((step, i) => {
    const blocos = step.blockIds.map((id) => porId.get(id)).filter((b): b is QuizBlock => !!b);
    const saltos: SaltoDoMapa[] = [];
    const incluir = (chave: string, alvo: string, condicao: string, origem: OrigemDoSalto) => {
      const j = findStepIndexForBlock(steps, alvo);
      if (j === i) return; // salto para a própria etapa não aparece no diagrama
      saltos.push({
        chave,
        origem,
        condicao,
        destino: j < 0 ? null : { numero: j + 1, nome: resumos[j].nome },
      });
    };
    for (const b of blocos) {
      for (const o of b.options ?? []) {
        if (!o.jumpToBlockId) continue;
        incluir(`${b.id}:o:${o.id}`, o.jumpToBlockId, `Se escolher “${o.label}”`, {
          tipo: "opcao",
          blockId: b.id,
          optionId: o.id,
        });
      }
      b.logicRules?.forEach((regra, indice) => {
        if (!regra.jumpToBlockId) return;
        incluir(`${b.id}:r:${indice}`, regra.jumpToBlockId, `Se ${resumirCondicao(regra)}`, {
          tipo: "regra",
          blockId: b.id,
          indice,
        });
      });
    }
    return { step, resumo: resumos[i], blocos, saltos };
  });
}
