"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/lib/cn";
import { formatCompact, formatNumber } from "@/lib/format";
import { valorEm, type Ponto } from "@/lib/views/series";

export type SerieGrafico = {
  id: string;
  nome: string;
  /** Cor da série (CSS var, ex.: "var(--chart-1)"). Texto nunca usa essa cor. */
  cor: string;
  pontos: Ponto[];
  /** Linha tracejada (ex.: views informadas, que não contam). */
  tracejada?: boolean;
};

type Props = {
  series: SerieGrafico[];
  /** "degrau": leituras avulsas — o valor fica igual até a próxima leitura (nada é interpolado).
   *  "linha": um ponto por dia. */
  modo?: "degrau" | "linha";
  /** Mostrar hora nas datas (leituras avulsas) ou só o dia. */
  comHora?: boolean;
  /** Linha vertical marcando um momento (ex.: última conferência). */
  marcador?: { x: number; rotulo: string } | null;
  altura?: number;
  /** Nome acessível do gráfico (também vira a legenda da tabela). */
  titulo: string;
  className?: string;
};

const FUSO = "America/Sao_Paulo";
const fmtDia = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit" });
const fmtDiaAno = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric" });
const fmtDataHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Topo do eixo em número "bonito" (1, 2, 2.5, 5 × 10^n). */
function topoBonito(v: number): number {
  if (v <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  const n = v / exp;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * exp;
}

const M = { top: 14, right: 14, bottom: 26, left: 46 };

/**
 * Gráfico de linhas a partir de dados REAIS (nunca preenche lacunas).
 * Linhas de 2px, legenda com 2+ séries, grade discreta, dica com
 * cruzeta ao passar o mouse ou com as setas do teclado, e tabela
 * equivalente para leitores de tela.
 */
export function LineChart({ series, modo = "degrau", comHora = false, marcador, altura = 220, titulo, className }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(640);
  const [ativo, setAtivo] = useState<number | null>(null);

  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setLargura(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const instantes = useMemo(
    () => [...new Set(series.flatMap((s) => s.pontos.map((p) => p.x)))].sort((a, b) => a - b),
    [series],
  );

  let xmin = instantes[0] ?? 0;
  let xmax = instantes.at(-1) ?? 1;
  if (xmin === xmax) {
    xmin -= 12 * 3_600_000;
    xmax += 12 * 3_600_000;
  }
  const ymax = topoBonito(Math.max(1, ...series.flatMap((s) => s.pontos.map((p) => p.y))));
  const iw = largura - M.left - M.right;
  const ih = altura - M.top - M.bottom;
  const sx = (x: number) => M.left + ((x - xmin) / (xmax - xmin)) * iw;
  const sy = (y: number) => M.top + ih - (y / ymax) * ih;

  const caminho = (pontos: Ponto[]) => {
    if (pontos.length === 0) return "";
    const [p0, ...resto] = pontos;
    let d = `M${sx(p0.x).toFixed(1)},${sy(p0.y).toFixed(1)}`;
    for (const p of resto) {
      d += modo === "degrau" ? `H${sx(p.x).toFixed(1)}V${sy(p.y).toFixed(1)}` : `L${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`;
    }
    if (modo === "degrau") d += `H${sx(xmax).toFixed(1)}`; // o último valor vale até a última leitura do gráfico
    return d;
  };

  /** Valor da série no instante (degrau: última leitura até ali; linha: ponto do dia). null = sem leitura ainda. */
  const valorNoInstante = (s: SerieGrafico, x: number): number | null => {
    if (!s.pontos.some((p) => p.x <= x)) return null;
    return modo === "degrau" ? valorEm(s.pontos, x) : (s.pontos.find((p) => p.x === x)?.y ?? valorEm(s.pontos, x));
  };

  const formatarData = (x: number) => (comHora ? fmtDataHora.format(x) : fmtDiaAno.format(x));
  const ticksX = instantes.length <= 2 ? instantes : [instantes[0], instantes[Math.floor(instantes.length / 2)], instantes.at(-1)!];

  const moverPara = (clientX: number) => {
    const el = caixa.current;
    if (!el || instantes.length === 0) return;
    const x = clientX - el.getBoundingClientRect().left;
    let melhor = 0;
    for (let i = 1; i < instantes.length; i++) {
      if (Math.abs(sx(instantes[i]) - x) < Math.abs(sx(instantes[melhor]) - x)) melhor = i;
    }
    setAtivo(melhor);
  };

  const teclado = (e: KeyboardEvent<HTMLDivElement>) => {
    if (instantes.length === 0) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const atual = ativo ?? instantes.length - 1;
      setAtivo(Math.min(instantes.length - 1, Math.max(0, atual + (e.key === "ArrowRight" ? 1 : -1))));
    }
    if (e.key === "Escape") setAtivo(null);
  };

  const xAtivo = ativo === null ? null : instantes[ativo];
  const dicaEsquerda = xAtivo === null ? 0 : Math.min(Math.max(sx(xAtivo) + 10, 0), largura - 236);

  return (
    <figure className={cn("w-full", className)}>
      {(series.length >= 2 || marcador) && (
        <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-300" aria-label="Legenda">
          {(series.length >= 2 ? series : []).map((s) => (
            <li key={s.id} className="flex items-center gap-2">
              <svg width="18" height="6" aria-hidden>
                <line
                  x1="1"
                  y1="3"
                  x2="17"
                  y2="3"
                  stroke={s.cor}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeDasharray={s.tracejada ? "4 3" : undefined}
                />
              </svg>
              {s.nome}
            </li>
          ))}
          {marcador && (
            <li className="flex items-center gap-2">
              <svg width="6" height="12" aria-hidden>
                <line x1="3" y1="0" x2="3" y2="12" stroke="var(--color-ink-400)" strokeWidth="1" />
              </svg>
              {marcador.rotulo}
            </li>
          )}
        </ul>
      )}

      <div
        ref={caixa}
        role="img"
        aria-label={`${titulo}. Use as setas para ver cada leitura.`}
        tabIndex={0}
        onKeyDown={teclado}
        onBlur={() => setAtivo(null)}
        onPointerMove={(e: PointerEvent<HTMLDivElement>) => moverPara(e.clientX)}
        onPointerLeave={() => setAtivo(null)}
        className="relative w-full rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-gold-500/50"
        style={{ height: altura }}
      >
        <svg width={largura} height={altura} className="block" aria-hidden>
          {/* Grade e eixo Y (discretos) */}
          {[0, ymax / 2, ymax].map((t) => (
            <g key={t}>
              <line
                x1={M.left}
                x2={largura - M.right}
                y1={sy(t)}
                y2={sy(t)}
                stroke={t === 0 ? "var(--color-ink-600)" : "var(--color-ink-700)"}
                strokeWidth="1"
              />
              <text x={M.left - 8} y={sy(t)} dy="0.32em" textAnchor="end" className="fill-ink-500 text-[11px] tabular">
                {formatCompact(t)}
              </text>
            </g>
          ))}
          {/* Eixo X: primeiro, meio e último dia */}
          {ticksX.map((x, i) => (
            <text
              key={x}
              x={sx(x)}
              y={altura - 6}
              textAnchor={ticksX.length > 1 && i === ticksX.length - 1 ? "end" : i === 0 ? "start" : "middle"}
              className="fill-ink-500 text-[11px] tabular"
            >
              {fmtDia.format(x)}
            </text>
          ))}

          {/* Marcador (ex.: última conferência) — o texto fica na legenda, sem colidir com nada */}
          {marcador && marcador.x >= xmin && marcador.x <= xmax && (
            <line x1={sx(marcador.x)} x2={sx(marcador.x)} y1={M.top} y2={M.top + ih} stroke="var(--color-ink-400)" strokeWidth="1" />
          )}

          {/* Séries */}
          {series.map((s) => (
            <path
              key={s.id}
              d={caminho(s.pontos)}
              fill="none"
              stroke={s.cor}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray={s.tracejada ? "5 4" : undefined}
            />
          ))}
          {/* Pontos: cada leitura real (degrau) ou só o último dia (linha) */}
          {series.map((s) =>
            (modo === "degrau" ? s.pontos : s.pontos.slice(-1)).map((p) => (
              <circle
                key={`${s.id}-${p.x}`}
                cx={sx(p.x)}
                cy={sy(p.y)}
                r="4"
                fill={s.cor}
                stroke="var(--color-ink-850)"
                strokeWidth="2"
              />
            )),
          )}

          {/* Cruzeta */}
          {xAtivo !== null && (
            <line x1={sx(xAtivo)} x2={sx(xAtivo)} y1={M.top} y2={M.top + ih} stroke="var(--color-ink-300)" strokeWidth="1" />
          )}
        </svg>

        {xAtivo !== null && (
          <div
            className="pointer-events-none absolute top-2 z-10 w-[226px] rounded-lg border border-ink-600 bg-ink-800 px-3 py-2 text-xs shadow-lg"
            style={{ left: dicaEsquerda }}
          >
            <p className="text-ink-400">{formatarData(xAtivo)}</p>
            {series.map((s) => {
              const v = valorNoInstante(s, xAtivo);
              return (
                <p key={s.id} className="mt-1 flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-ink-300">
                    <span aria-hidden className="inline-block h-0.5 w-3 rounded" style={{ background: s.cor }} />
                    {s.nome}
                  </span>
                  <span className="font-semibold text-ink-100 tabular">{v === null ? "—" : formatNumber(v)}</span>
                </p>
              );
            })}
          </div>
        )}
      </div>

      {/* A mesma informação em tabela, para leitores de tela */}
      <table className="sr-only">
        <caption>{titulo}</caption>
        <thead>
          <tr>
            <th scope="col">Data</th>
            {series.map((s) => (
              <th key={s.id} scope="col">
                {s.nome}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {instantes.map((x) => (
            <tr key={x}>
              <td>{formatarData(x)}</td>
              {series.map((s) => {
                const v = valorNoInstante(s, x);
                return <td key={s.id}>{v === null ? "sem leitura" : formatNumber(v)}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
