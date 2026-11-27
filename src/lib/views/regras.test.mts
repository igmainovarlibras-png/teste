import { test } from "node:test";
import assert from "node:assert/strict";
import { ehVerificada, parseVisualizacoes, proximoInformeEm } from "./regras.ts";

test("número de visualizações: aceita ponto de milhar, recusa o resto", () => {
  assert.equal(parseVisualizacoes("12.500"), 12500);
  assert.equal(parseVisualizacoes(" 1500000 "), 1500000);
  assert.equal(parseVisualizacoes("0"), 0);
  assert.equal(parseVisualizacoes("-5"), null);
  assert.equal(parseVisualizacoes("1,5"), null);
  assert.equal(parseVisualizacoes("12 mil"), null);
  assert.equal(parseVisualizacoes(""), null);
  assert.equal(parseVisualizacoes("999.999.999.999"), null); // acima do limite
});

test("informadas pelo editor nunca contam como verificadas", () => {
  assert.equal(ehVerificada("informado_editor"), false);
  assert.equal(ehVerificada("ajuste_admin"), true);
  assert.equal(ehVerificada("youtube_api"), true);
});

test("editor só informa de novo depois de 6 horas", () => {
  const agora = new Date("2026-11-09T15:00:00Z");
  assert.equal(proximoInformeEm(null, agora), null);
  assert.equal(proximoInformeEm("2026-11-09T08:00:00Z", agora), null); // 7h atrás: já pode
  assert.equal(proximoInformeEm("2026-11-09T13:00:00Z", agora)?.toISOString(), "2026-11-09T19:00:00.000Z");
});
