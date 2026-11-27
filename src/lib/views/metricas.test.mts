import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_BYTES_COMPROVANTE, detectarImagem, validarComprovante } from "./comprovante.ts";
import { diasDoPeriodo, organizarSerieAdmin, seriesDaPublicacao, somarSeries, temDadosParaGrafico, valorEm } from "./series.ts";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 0, 0, 0]);

test("COMPROVANTE · reconhece JPG, PNG e WEBP pelo conteúdo real", () => {
  assert.equal(detectarImagem(PNG), "image/png");
  assert.equal(detectarImagem(JPG), "image/jpeg");
  assert.equal(detectarImagem(WEBP), "image/webp");
  assert.equal(detectarImagem(PDF), null);
  assert.equal(detectarImagem(new Uint8Array([0x89, 0x50])), null);
});

test("COMPROVANTE · recusa vazio, grande, tipo errado e arquivo disfarçado", () => {
  assert.deepEqual(validarComprovante({ tamanho: 2048, tipoDeclarado: "image/png", inicio: PNG }), { ok: true, tipo: "image/png", extensao: "png" });
  assert.deepEqual(validarComprovante({ tamanho: 900, tipoDeclarado: "image/jpeg", inicio: JPG }), { ok: true, tipo: "image/jpeg", extensao: "jpg" });
  const erro = (a: Parameters<typeof validarComprovante>[0]) => {
    const r = validarComprovante(a);
    return r.ok ? "" : r.erro;
  };
  assert.match(erro({ tamanho: 0, tipoDeclarado: "image/png", inicio: PNG }), /vazio/);
  assert.match(erro({ tamanho: MAX_BYTES_COMPROVANTE + 1, tipoDeclarado: "image/png", inicio: PNG }), /5 MB/);
  assert.match(erro({ tamanho: 500, tipoDeclarado: "application/pdf", inicio: PDF }), /JPG, PNG ou WEBP/);
  assert.match(erro({ tamanho: 500, tipoDeclarado: "image/gif", inicio: PNG }), /JPG, PNG ou WEBP/);
  assert.match(erro({ tamanho: 500, tipoDeclarado: "image/png", inicio: PDF }), /não é uma imagem/); // PDF renomeado
  assert.match(erro({ tamanho: 500, tipoDeclarado: "image/png", inicio: JPG }), /não bate/);
});

test("GRÁFICO · séries de uma publicação usam só as leituras reais, em ordem", () => {
  const s = seriesDaPublicacao([
    { em: "2026-11-08T10:00:00Z", total: 12000, validas: 11500, verificada: true },
    { em: "2026-11-06T10:00:00Z", total: 9000, validas: 0, verificada: false },
    { em: "2026-11-09T10:00:00Z", total: 15000, validas: 0, verificada: false },
  ]);
  assert.deepEqual(s.verificadas, [{ x: Date.parse("2026-11-08T10:00:00Z"), y: 11500 }]);
  assert.deepEqual(
    s.informadas.map((p) => p.y),
    [9000, 15000],
  );
  assert.equal(temDadosParaGrafico([s.verificadas, s.informadas]), true);
  assert.equal(temDadosParaGrafico([[{ x: 1, y: 5 }], []]), false); // 1 leitura só: sem gráfico
});

test("GRÁFICO · soma de publicações mantém a última leitura de cada uma (degrau, sem inventar)", () => {
  const a = [{ x: 1, y: 100 }, { x: 3, y: 300 }];
  const b = [{ x: 2, y: 50 }];
  assert.equal(valorEm(a, 0), 0);
  assert.equal(valorEm(a, 2), 100);
  assert.deepEqual(somarSeries([a, b]), [
    { x: 1, y: 100 },
    { x: 2, y: 150 },
    { x: 3, y: 350 },
  ]);
});

test("GRÁFICO · série do admin: geral, por campanha, 'Outras' e falta de dados", () => {
  const dias = diasDoPeriodo("2026-11-07", "2026-11-09");
  assert.deepEqual(dias, ["2026-11-07", "2026-11-08", "2026-11-09"]);
  const r = organizarSerieAdmin(
    [
      { dia: "2026-11-08", campanhaId: "a", campanha: "Alpha", views: 1000, publicacoes: 1 },
      { dia: "2026-11-09", campanhaId: "a", campanha: "Alpha", views: 1500, publicacoes: 2 },
      { dia: "2026-11-09", campanhaId: "b", campanha: "Beta", views: 400, publicacoes: 1 },
      { dia: "2026-11-09", campanhaId: "c", campanha: "Gama", views: 100, publicacoes: 1 },
    ],
    dias,
    2,
  );
  assert.deepEqual(r.geral.map((p) => p.y), [0, 1000, 2000]);
  assert.deepEqual(r.principais.map((c) => [c.nome, c.final]), [["Alpha", 1500], ["Beta", 400]]);
  assert.deepEqual([r.outras?.nome, r.outras?.final], ["Outras (1)", 100]);
  assert.equal(r.temDados, true);
  assert.equal(organizarSerieAdmin([], dias).temDados, false);
});
