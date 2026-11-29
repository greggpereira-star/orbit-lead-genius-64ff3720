/**
 * Executa as ações de uma regra para um job, SEM repetir o que já deu certo.
 *
 * O laço antigo rodava TODAS as ações a cada tentativa. Com uma regra
 * "enviar mensagem → mover etapa", uma falha em "mover etapa" fazia o job ser
 * retentado e a mensagem sair DE NOVO — até 4 vezes. Para envio ao cliente isso
 * é pior que a falha original: é spam para quem o produto deveria proteger.
 *
 * Aqui, o resultado de cada ação é identificado pelo id dela. Na tentativa
 * seguinte, quem já terminou em `ok` (ou foi `pulada` por decisão) é carregado
 * sem executar; `falhou`, `adiada` e o que nunca rodou vão de novo.
 */

export interface ResultadoDeAcao {
  /** Id da ação (`automation_actions.id`). */
  id: string;
  acao: string;
  status: "ok" | "pulada" | "falhou" | "adiada";
  detalhe?: string;
  /** Só em "adiada": a partir de quando executar de novo (ISO). */
  ate?: string;
}

export interface AcaoDoJob {
  id: string;
  action_type: string;
  sort_order: number;
}

export interface SaidaDoJob {
  resultados: ResultadoDeAcao[];
  algumaFalhou: boolean;
  /** Quantas ações foram realmente executadas nesta tentativa. */
  executadas: number;
}

export async function executarAcoes(
  acoes: AcaoDoJob[],
  anteriores: ResultadoDeAcao[] | null | undefined,
  executarUma: (acao: AcaoDoJob) => Promise<Omit<ResultadoDeAcao, "id">>,
  /**
   * Chamado depois de CADA ação executada, com o que já está feito. Quem grava
   * isto no banco garante que uma queda no meio do job não perde o registro de
   * "a mensagem já saiu" — e a retentativa não a reenvia.
   */
  aoTerminarAcao?: (feitasAteAqui: ResultadoDeAcao[]) => Promise<void>,
): Promise<SaidaDoJob> {
  const feitas = new Map<string, ResultadoDeAcao>();
  for (const r of Array.isArray(anteriores) ? anteriores : []) {
    // `pulada` NÃO se repete: foi uma decisão (opt-out, número inválido). Fora do
    // horário não é "pulada" e sim `adiada`: volta a rodar quando a janela abre,
    // e o opt-out é conferido de novo nessa hora.
    if (r && typeof r.id === "string" && (r.status === "ok" || r.status === "pulada"))
      feitas.set(r.id, r);
  }

  const resultados: ResultadoDeAcao[] = [];
  let executadas = 0;
  for (const acao of acoes) {
    const anterior = feitas.get(acao.id);
    if (anterior) {
      resultados.push(anterior);
      continue;
    }
    const r = await executarUma(acao);
    executadas += 1;
    resultados.push({ ...r, id: acao.id });
    if (aoTerminarAcao) await aoTerminarAcao([...resultados]);
  }

  return { resultados, algumaFalhou: resultados.some((r) => r.status === "falhou"), executadas };
}
