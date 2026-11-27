import { test } from "node:test";
import assert from "node:assert/strict";
import { aplicarLimites, calcularGanhoCentavos } from "./earnings.ts";

test("R$ 10 a cada 10.000 views é proporcional", () => {
  assert.equal(calcularGanhoCentavos(10_000, 1_000, 10_000), 1_000);
  assert.equal(calcularGanhoCentavos(15_000, 1_000, 10_000), 1_500);
  assert.equal(calcularGanhoCentavos(0, 1_000, 10_000), 0);
});

test("arredonda para baixo no centavo (nunca paga a mais)", () => {
  // 9.999 views → 999,9 centavos → 999
  assert.equal(calcularGanhoCentavos(9_999, 1_000, 10_000), 999);
  // 1 view → 0,1 centavo → 0
  assert.equal(calcularGanhoCentavos(1, 1_000, 10_000), 0);
});

test("não perde precisão em números grandes", () => {
  assert.equal(calcularGanhoCentavos(2_000_000_000, 99_999, 1_000), 199_998_000_000);
});

test("rejeita entradas inválidas", () => {
  assert.throws(() => calcularGanhoCentavos(-1, 1_000, 10_000), RangeError);
  assert.throws(() => calcularGanhoCentavos(10, 0, 10_000), RangeError);
  assert.throws(() => calcularGanhoCentavos(10, 1_000, 0), RangeError);
  assert.throws(() => calcularGanhoCentavos(1.5, 1_000, 10_000), RangeError);
});

const base = {
  metaMinimaViews: 5_000,
  limiteIndividualCentavos: 50_000,
  jaRecebidoCentavos: 0,
  orcamentoRestanteCentavos: 1_000_000,
};

test("abaixo da meta mínima não recebe", () => {
  assert.equal(aplicarLimites(4_999, 499, base), 0);
  assert.equal(aplicarLimites(5_000, 500, base), 500);
});

test("respeita o limite individual", () => {
  assert.equal(aplicarLimites(1_000_000, 100_000, base), 50_000);
  assert.equal(aplicarLimites(1_000_000, 100_000, { ...base, jaRecebidoCentavos: 45_000 }), 5_000);
  assert.equal(aplicarLimites(1_000_000, 100_000, { ...base, jaRecebidoCentavos: 60_000 }), 0);
});

test("nunca ultrapassa o orçamento restante da campanha", () => {
  assert.equal(aplicarLimites(1_000_000, 40_000, { ...base, orcamentoRestanteCentavos: 12_345 }), 12_345);
  assert.equal(aplicarLimites(1_000_000, 40_000, { ...base, orcamentoRestanteCentavos: 0 }), 0);
});

test("sem limite individual usa só o orçamento", () => {
  assert.equal(
    aplicarLimites(1_000_000, 900_000, { ...base, limiteIndividualCentavos: null }),
    900_000,
  );
});
