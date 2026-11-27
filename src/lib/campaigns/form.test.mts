import { test } from "node:test";
import assert from "node:assert/strict";
import { fimDoDia, formatDateBR, paraDataLocal } from "../dates.ts";
import {
  VALORES_VAZIOS,
  camposEditaveis,
  centavosParaTexto,
  parseCentavos,
  parseInteiro,
  travaDaCampanha,
  validarCampanha,
  valoresDaCampanha,
} from "./form.ts";

const valida = {
  ...VALORES_VAZIOS,
  nome: "  Cortes   da Temporada 4 ",
  descricao: "Os melhores momentos.",
  redes: ["tiktok", "youtube", "invalida"],
  valor: "10,00",
  viewsPorLote: "10.000",
  metaMinima: "5.000",
  orcamento: "R$ 5.000,00",
  limite: "500",
  inicio: "2026-11-10",
  fim: "2026-12-10",
};

test("dinheiro digitado vira centavos sem erro de arredondamento", () => {
  const casos: [string, number | null][] = [
    ["10", 1000],
    ["10,5", 1050],
    ["10,50", 1050],
    ["R$ 1.000,00", 100000],
    ["1.000", 100000],
    ["10.50", 1050],
    ["0,01", 1],
    ["19,99", 1999],
    ["", null],
    ["abc", null],
    ["10,999", null],
    ["-5", null],
  ];
  for (const [entrada, esperado] of casos) assert.equal(parseCentavos(entrada), esperado, `"${entrada}"`);
  assert.equal(centavosParaTexto(100000), "1.000,00");
  assert.equal(centavosParaTexto(1050), "10,50");
  assert.equal(parseCentavos(centavosParaTexto(123456789)), 123456789); // ida e volta
});

test("números inteiros aceitam ponto de milhar", () => {
  assert.equal(parseInteiro("10.000"), 10000);
  assert.equal(parseInteiro("10000"), 10000);
  assert.equal(parseInteiro("1,5"), null);
  assert.equal(parseInteiro(""), null);
});

test("campanha válida vira o formato do banco", () => {
  const r = validarCampanha(valida);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.deepEqual(r.dados, {
    name: "Cortes da Temporada 4",
    description: "Os melhores momentos.",
    rules: null,
    requirements: null,
    networks: ["tiktok", "youtube"], // rede desconhecida é ignorada
    rate_cents: 1000,
    views_per_unit: 10000,
    min_views: 5000,
    budget_total_cents: 500000,
    per_editor_limit_cents: 50000,
    starts_at: "2026-11-10T00:00:00-03:00",
    ends_at: "2026-12-10T23:59:59-03:00",
  });
});

test("erros claros para cada campo", () => {
  const r = validarCampanha({ ...VALORES_VAZIOS, nome: "ab", viewsPorLote: "0", metaMinima: "x", inicio: "2026-02-31" });
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.deepEqual(Object.keys(r.erros).sort(), ["fim", "inicio", "metaMinima", "nome", "orcamento", "redes", "valor", "viewsPorLote"]);

  const limiteAlto = validarCampanha({ ...valida, limite: "6.000,00" });
  assert.equal(!limiteAlto.ok && limiteAlto.erros.limite, "O limite por editor não pode passar do orçamento.");
  const valorAlto = validarCampanha({ ...valida, valor: "6.000,00" });
  assert.equal(!valorAlto.ok && valorAlto.erros.valor, "O valor por pagamento não pode ser maior que o orçamento.");
  const datas = validarCampanha({ ...valida, inicio: "2026-12-11" });
  assert.ok(!datas.ok && datas.erros.fim);
  const semLimite = validarCampanha({ ...valida, limite: "" });
  assert.ok(semLimite.ok && semLimite.dados.per_editor_limit_cents === null);
});

test("travas: com participantes não muda pagamento; encerrada só muda textos", () => {
  const r = validarCampanha(valida);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(travaDaCampanha("ativa", 0), "nenhuma");
  assert.equal(travaDaCampanha("ativa", 3), "participantes");
  assert.equal(travaDaCampanha("encerrada", 0), "encerrada");

  const comParticipantes = camposEditaveis(r.dados, "participantes");
  assert.deepEqual(Object.keys(comParticipantes).sort(), ["budget_total_cents", "description", "ends_at", "name", "requirements", "rules"]);
  const encerrada = camposEditaveis(r.dados, "encerrada");
  assert.deepEqual(Object.keys(encerrada).sort(), ["description", "name", "requirements", "rules"]);
});

test("datas: o último segundo do dia continua sendo o mesmo dia em Brasília", () => {
  const fim = new Date(fimDoDia("2026-11-30")).toISOString(); // 2026-12-01T02:59:59Z
  assert.equal(paraDataLocal(fim), "2026-11-30");
  assert.equal(formatDateBR(fim), "30/11/2026");
  assert.equal(formatDateBR("2026-11-30"), "30/11/2026");

  const v = valoresDaCampanha({
    nome: "X",
    descricao: null,
    regras: null,
    requisitos: null,
    redes: ["tiktok"],
    valorCentavos: 1000,
    viewsPorLote: 10000,
    metaMinimaViews: 0,
    orcamentoTotalCentavos: 500000,
    limiteIndividualCentavos: null,
    inicio: "2026-11-10T03:00:00+00:00",
    fim,
  });
  assert.deepEqual(
    { valor: v.valor, views: v.viewsPorLote, orcamento: v.orcamento, limite: v.limite, inicio: v.inicio, fim: v.fim },
    { valor: "10,00", views: "10.000", orcamento: "5.000,00", limite: "", inicio: "2026-11-10", fim: "2026-11-30" },
  );
});
