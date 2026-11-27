import assert from "node:assert/strict";
import { test } from "node:test";
import { contarUltimosDias, diasRestantes, ganhosPorPublicacao, proporcao, resumirPublicacoes, somarDias } from "./resumo.ts";

test("dashboard admin: novos cadastros nos últimos 30 dias e soma de dias", () => {
  const agora = new Date("2026-11-27T12:00:00Z");
  assert.equal(contarUltimosDias([], 30, agora), 0);
  assert.equal(contarUltimosDias(["2026-11-20T00:00:00Z", "2026-10-01T00:00:00Z", "2026-11-27T11:00:00Z"], 30, agora), 2);
  assert.equal(somarDias("2026-11-27", -29), "2026-10-29");
  assert.equal(somarDias("2026-12-31", 1), "2027-01-01");
});

test("dashboard: sem publicações, tudo zero (nada inventado)", () => {
  assert.deepEqual(resumirPublicacoes([]), {
    enviadas: 0,
    emAnalise: 0,
    aprovadas: 0,
    recusadas: 0,
    viewsVerificadas: 0,
    aprovadasSemVerificacao: 0,
  });
});

test("dashboard: só views verificadas de aprovadas entram na soma", () => {
  const r = resumirPublicacoes([
    { status: "aguardando", viewsVerificadas: null },
    { status: "em_analise", viewsVerificadas: null },
    { status: "aprovada", viewsVerificadas: 1000 },
    { status: "aprovada", viewsVerificadas: null },
    { status: "recusada", viewsVerificadas: 999 },
    { status: "removida", viewsVerificadas: 5000 },
  ]);
  assert.equal(r.enviadas, 6);
  assert.equal(r.emAnalise, 2);
  assert.equal(r.aprovadas, 2);
  assert.equal(r.recusadas, 1);
  assert.equal(r.viewsVerificadas, 1000);
  assert.equal(r.aprovadasSemVerificacao, 1);
});

test("dashboard: ganhos cancelados não contam", () => {
  const m = ganhosPorPublicacao([
    { publicacaoId: "a", valor: 500, situacao: "aprovado" },
    { publicacaoId: "a", valor: 200, situacao: "pendente" },
    { publicacaoId: "a", valor: 999, situacao: "cancelado" },
    { publicacaoId: "b", valor: 300, situacao: "cancelado" },
  ]);
  assert.equal(m.get("a"), 700);
  assert.equal(m.has("b"), false);
});

test("dashboard: dias restantes e proporção nunca negativos nem divididos por zero", () => {
  const agora = new Date("2026-11-27T12:00:00Z");
  assert.equal(diasRestantes("2026-11-30T12:00:00Z", agora), 3);
  assert.equal(diasRestantes("2026-11-01T00:00:00Z", agora), 0);
  assert.equal(proporcao(50, 0), 0);
  assert.equal(proporcao(50, 100), 0.5);
  assert.equal(proporcao(150, 100), 1);
});
