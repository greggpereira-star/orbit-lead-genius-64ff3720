import { z } from "zod";

export const CHAVES_DE_RASTREIO = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "fbclid",
  "gclid",
] as const;

/** Valor estranho no endereço vira "ausente": quem clicou no anúncio vê o quiz, nunca um erro. */
const texto = z.string().optional().catch(undefined);

export const buscaDoQuiz = z.object({
  preview: z
    .union([z.literal("1"), z.literal("true"), z.literal(1), z.boolean()])
    .optional()
    .catch(undefined),
  utm_source: texto,
  utm_medium: texto,
  utm_campaign: texto,
  utm_content: texto,
  utm_term: texto,
  fbclid: texto,
  gclid: texto,
});
