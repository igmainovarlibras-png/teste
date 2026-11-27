/**
 * Monta as séries dos gráficos a partir de LEITURAS REAIS do banco.
 * Nada é estimado: entre duas leituras o valor fica igual à última
 * leitura conhecida (degrau), e só existem pontos onde houve leitura.
 * Sem dependências do Next, para rodar em `npm test`.
 */

export type Ponto = { x: number; y: number };

export type LeituraSerie = { em: string; total: number; validas: number; verificada: boolean };

/** Pontos de UMA publicação: verificadas (válidas) e informadas, em ordem de data. */
export function seriesDaPublicacao(leituras: LeituraSerie[]): { verificadas: Ponto[]; informadas: Ponto[] } {
  const ordenadas = [...leituras].sort((a, b) => Date.parse(a.em) - Date.parse(b.em));
  return {
    verificadas: ordenadas.filter((l) => l.verificada).map((l) => ({ x: Date.parse(l.em), y: l.validas })),
    informadas: ordenadas.filter((l) => !l.verificada).map((l) => ({ x: Date.parse(l.em), y: l.total })),
  };
}

/** Valor de uma série em degrau no instante x (última leitura até x; 0 antes da primeira). */
export function valorEm(pontos: Ponto[], x: number): number {
  let v = 0;
  for (const p of pontos) {
    if (p.x <= x) v = p.y;
    else break;
  }
  return v;
}

/**
 * Soma de várias publicações ao longo do tempo: em cada instante em que
 * ALGUMA publicação teve leitura, soma a última leitura de cada uma.
 */
export function somarSeries(series: Ponto[][]): Ponto[] {
  const instantes = [...new Set(series.flatMap((s) => s.map((p) => p.x)))].sort((a, b) => a - b);
  return instantes.map((x) => ({ x, y: series.reduce((soma, s) => soma + valorEm(s, x), 0) }));
}

/** Há dados suficientes para desenhar uma evolução? (pelo menos 2 leituras no total) */
export function temDadosParaGrafico(series: Ponto[][]): boolean {
  return series.reduce((n, s) => n + s.length, 0) >= 2;
}

/* ------------------------------------------------------------------ */
/* Admin: série diária por campanha (vinda de admin_serie_visualizacoes) */
/* ------------------------------------------------------------------ */

export type LinhaSerieDia = { dia: string; campanhaId: string; campanha: string; views: number; publicacoes: number };

export type SerieCampanha = { id: string; nome: string; pontos: Ponto[]; final: number; publicacoes: number };

/** Lista de dias (AAAA-MM-DD) entre início e fim, inclusive. */
export function diasDoPeriodo(inicio: string, fim: string): string[] {
  const dias: string[] = [];
  const d = new Date(`${inicio}T12:00:00Z`);
  const ate = new Date(`${fim}T12:00:00Z`);
  while (d <= ate) {
    dias.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return dias;
}

const xDoDia = (dia: string) => Date.parse(`${dia}T12:00:00-03:00`);

/**
 * Organiza as linhas do banco em: série geral, série por campanha e o valor
 * final de cada campanha. Dia sem linha = nenhuma view verificada até ali (0).
 * Mais de `maxCampanhas`: as menores viram "Outras" (nunca uma cor repetida).
 */
export function organizarSerieAdmin(linhas: LinhaSerieDia[], dias: string[], maxCampanhas = 7) {
  const porCampanha = new Map<string, { nome: string; porDia: Map<string, number>; publicacoes: number }>();
  for (const l of linhas) {
    const c = porCampanha.get(l.campanhaId) ?? { nome: l.campanha, porDia: new Map(), publicacoes: 0 };
    c.porDia.set(l.dia, l.views);
    c.publicacoes = Math.max(c.publicacoes, l.publicacoes);
    porCampanha.set(l.campanhaId, c);
  }

  const campanhas: SerieCampanha[] = [...porCampanha.entries()].map(([id, c]) => {
    const pontos = dias.map((dia) => ({ x: xDoDia(dia), y: c.porDia.get(dia) ?? 0 }));
    return { id, nome: c.nome, pontos, final: pontos.at(-1)?.y ?? 0, publicacoes: c.publicacoes };
  });

  const geral = dias.map((dia, i) => ({ x: xDoDia(dia), y: campanhas.reduce((s, c) => s + c.pontos[i].y, 0) }));
  const ordenadas = [...campanhas].sort((a, b) => b.final - a.final || a.nome.localeCompare(b.nome));
  const principais = ordenadas.slice(0, maxCampanhas);
  const resto = ordenadas.slice(maxCampanhas);
  const outras: SerieCampanha | null =
    resto.length === 0
      ? null
      : {
          id: "outras",
          nome: `Outras (${resto.length})`,
          pontos: dias.map((dia, i) => ({ x: xDoDia(dia), y: resto.reduce((s, c) => s + c.pontos[i].y, 0) })),
          final: resto.reduce((s, c) => s + c.final, 0),
          publicacoes: resto.reduce((s, c) => s + c.publicacoes, 0),
        };

  return {
    geral,
    campanhas: ordenadas,
    principais,
    outras,
    temDados: geral.some((p) => p.y > 0),
  };
}
