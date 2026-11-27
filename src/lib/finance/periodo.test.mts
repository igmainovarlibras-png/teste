import { test } from "node:test";
import assert from "node:assert/strict";
import { celulaCsv, reaisCsv, resolverPeriodo, somarDias } from "./periodo.ts";

test("PERÍODO · padrão de 30 dias, atalhos, datas invertidas e limite de 1 ano", () => {
  const hoje = "2026-11-09";
  const padrao = resolverPeriodo({}, hoje);
  assert.deepEqual([padrao.inicio, padrao.fim], ["2026-10-11", "2026-11-09"]);
  assert.equal(padrao.inicioISO, "2026-10-11T00:00:00-03:00");
  assert.equal(padrao.fimISO, "2026-11-10T00:00:00-03:00"); // fim exclusivo: inclui o dia inteiro
  const sete = resolverPeriodo({ dias: "7" }, hoje);
  assert.deepEqual([sete.inicio, sete.fim, sete.preset], ["2026-11-03", "2026-11-09", 7]);
  const invertido = resolverPeriodo({ de: "2026-11-05", ate: "2026-11-01" }, hoje);
  assert.deepEqual([invertido.inicio, invertido.fim], ["2026-11-01", "2026-11-05"]);
  assert.ok(invertido.aviso);
  const longo = resolverPeriodo({ de: "2024-01-01", ate: "2026-11-09" }, hoje);
  assert.equal(longo.inicio, somarDias("2026-11-09", -365));
  assert.equal(resolverPeriodo({ de: "2026-02-30" }, hoje).inicio, "2026-10-11"); // data inválida é ignorada
});

test("CSV · valores em reais com vírgula e células protegidas contra fórmulas", () => {
  assert.equal(reaisCsv(123456), "1234,56");
  assert.equal(reaisCsv(5), "0,05");
  assert.equal(reaisCsv(-2000), "-20,00");
  assert.equal(celulaCsv('Corte "épico"'), '"Corte ""épico"""');
  assert.equal(celulaCsv("=HYPERLINK(1)"), `"'=HYPERLINK(1)"`);
  assert.equal(celulaCsv(null), '""');
});
