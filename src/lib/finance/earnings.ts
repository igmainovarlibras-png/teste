/**
 * Cálculo de ganhos por visualizações (espelho da função SQL
 * `public.calcular_ganho_centavos`). O valor OFICIAL é sempre calculado
 * no banco/servidor; esta versão serve para exibir prévias na tela.
 *
 * Regra: proporcional, arredondando PARA BAIXO no centavo.
 * Ex.: R$ 10,00 a cada 10.000 views → 15.000 views = R$ 15,00.
 */
export function calcularGanhoCentavos(
  viewsValidas: number,
  valorCentavos: number,
  viewsPorLote: number,
): number {
  if (!Number.isInteger(viewsValidas) || viewsValidas < 0) {
    throw new RangeError("viewsValidas deve ser um inteiro >= 0");
  }
  if (!Number.isInteger(valorCentavos) || valorCentavos <= 0) {
    throw new RangeError("valorCentavos deve ser um inteiro > 0");
  }
  if (!Number.isInteger(viewsPorLote) || viewsPorLote <= 0) {
    throw new RangeError("viewsPorLote deve ser um inteiro > 0");
  }
  // BigInt evita estouro de precisão em campanhas muito grandes.
  return Number((BigInt(viewsValidas) * BigInt(valorCentavos)) / BigInt(viewsPorLote));
}

export type LimitesGanho = {
  /** Meta mínima de views para começar a receber. */
  metaMinimaViews: number;
  /** Teto que um editor pode receber na campanha (null = sem teto). */
  limiteIndividualCentavos: number | null;
  /** Quanto o editor já tem comprometido nesta campanha. */
  jaRecebidoCentavos: number;
  /** Orçamento que ainda resta na campanha. */
  orcamentoRestanteCentavos: number;
};

/**
 * Aplica meta mínima, limite individual e orçamento restante.
 * Nunca devolve valor negativo e nunca ultrapassa o orçamento.
 */
export function aplicarLimites(
  viewsValidas: number,
  ganhoBrutoCentavos: number,
  limites: LimitesGanho,
): number {
  if (viewsValidas < limites.metaMinimaViews) return 0;
  const tetoIndividual =
    limites.limiteIndividualCentavos === null
      ? Number.POSITIVE_INFINITY
      : Math.max(0, limites.limiteIndividualCentavos - limites.jaRecebidoCentavos);
  return Math.max(
    0,
    Math.min(ganhoBrutoCentavos, tetoIndividual, limites.orcamentoRestanteCentavos),
  );
}
