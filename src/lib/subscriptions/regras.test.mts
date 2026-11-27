import { test } from "node:test";
import assert from "node:assert/strict";
import { diasAte, situacaoAssinante, situacaoPeriodo } from "./regras.ts";

const agora = new Date("2026-11-08T15:00:00Z");
const daqui = (dias: number) => new Date(agora.getTime() + dias * 86_400_000).toISOString();

test("situação do editor: ativa, vencendo (até 7 dias), vencida e gratuito", () => {
  assert.equal(situacaoAssinante({ ativa: true, teveAssinatura: true, validaAte: daqui(20) }, agora), "ativa");
  assert.equal(situacaoAssinante({ ativa: true, teveAssinatura: true, validaAte: daqui(7) }, agora), "vencendo");
  assert.equal(situacaoAssinante({ ativa: true, teveAssinatura: true, validaAte: daqui(0.5) }, agora), "vencendo");
  assert.equal(situacaoAssinante({ ativa: false, teveAssinatura: true, validaAte: null }, agora), "vencida");
  assert.equal(situacaoAssinante({ ativa: false, teveAssinatura: false, validaAte: null }, agora), "gratuito");
  assert.equal(diasAte(daqui(29.2), agora), 30);
  assert.equal(diasAte(daqui(-3), agora), 0);
});

test("situação de cada período do histórico", () => {
  assert.equal(situacaoPeriodo({ status: "ativa", inicio: daqui(-1), fim: daqui(29) }, agora), "valendo");
  assert.equal(situacaoPeriodo({ status: "ativa", inicio: daqui(29), fim: daqui(89) }, agora), "agendada");
  assert.equal(situacaoPeriodo({ status: "ativa", inicio: daqui(-40), fim: daqui(-10) }, agora), "vencida");
  assert.equal(situacaoPeriodo({ status: "expirada", inicio: daqui(-40), fim: daqui(-10) }, agora), "vencida");
  assert.equal(situacaoPeriodo({ status: "cancelada", inicio: daqui(-1), fim: daqui(29) }, agora), "cancelada");
  assert.equal(situacaoPeriodo({ status: "pendente", inicio: null, fim: null }, agora), "pendente");
});
