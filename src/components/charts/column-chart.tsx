import { cn } from "@/lib/cn";

type Point = { label: string; value: number };

/** Arredonda o topo do eixo para um número "bonito" (1, 2, 2.5, 5 × 10^n). */
function niceMax(v: number): number {
  if (v <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  const n = v / exp;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * exp;
}

/**
 * Gráfico de colunas de UMA série (sem legenda: o título do cartão nomeia a série).
 * Colunas finas (≤24px), topo arredondado, base reta; dica ao passar o mouse
 * ou focar com o teclado; tabela oculta para leitores de tela.
 */
export function ColumnChart({
  data,
  seriesName,
  format,
  formatAxis = format,
  height = 200,
  className,
}: {
  data: Point[];
  seriesName: string;
  format: (n: number) => string;
  formatAxis?: (n: number) => string;
  height?: number;
  className?: string;
}) {
  const max = niceMax(Math.max(...data.map((d) => d.value)));
  const ticks = [max, max / 2, 0];
  const peak = data.reduce((a, b) => (b.value > a.value ? b : a), data[0]);

  return (
    <figure className={cn("w-full", className)}>
      <div className="flex gap-3" style={{ height }}>
        {/* Eixo Y (recessivo) */}
        <div aria-hidden className="relative w-10 shrink-0 text-right text-[11px] text-ink-500 tabular">
          {ticks.map((t, i) => (
            <span
              key={t}
              className="absolute right-0 -translate-y-1/2"
              style={{ top: `${(i / (ticks.length - 1)) * 100}%` }}
            >
              {formatAxis(t)}
            </span>
          ))}
        </div>

        <div className="relative flex-1">
          {ticks.map((t, i) => (
            <div
              key={t}
              aria-hidden
              className={cn(
                "absolute inset-x-0 border-t",
                i === ticks.length - 1 ? "border-ink-600" : "border-dashed border-ink-700/70",
              )}
              style={{ top: `${(i / (ticks.length - 1)) * 100}%` }}
            />
          ))}

          <ol className="absolute inset-0 flex items-end gap-[2px]" aria-hidden>
            {data.map((d) => {
              const pct = (d.value / max) * 100;
              const isPeak = d === peak;
              return (
                <li
                  key={d.label}
                  tabIndex={0}
                  className="group relative flex h-full flex-1 cursor-default items-end justify-center outline-none"
                >
                  <span
                    className="block w-full max-w-6 rounded-t-[4px] bg-gold-500 transition-colors group-hover:bg-gold-300 group-focus-visible:bg-gold-300"
                    style={{ height: `${pct}%` }}
                  />
                  {/* Rótulo direto só no pico (seletivo) */}
                  {isPeak && (
                    <span
                      className="pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold text-ink-200 tabular transition-opacity group-hover:opacity-0"
                      style={{ bottom: `calc(${pct}% + 6px)` }}
                    >
                      {formatAxis(d.value)}
                    </span>
                  )}
                  {/* Dica */}
                  <span
                    className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg border border-ink-600 bg-ink-800 px-2.5 py-1.5 text-xs opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                    style={{ bottom: `calc(${Math.min(pct, 78)}% + 10px)` }}
                  >
                    <span className="block text-ink-400">{d.label}</span>
                    <span className="block font-semibold text-ink-100 tabular">{format(d.value)}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      {/* Eixo X: mostra um rótulo a cada 2 (menos poluição) */}
      <div aria-hidden className="mt-2 flex gap-[2px] pl-[3.25rem] text-[11px] text-ink-500">
        {data.map((d, i) => (
          <span key={d.label} className="flex-1 text-center tabular">
            {i % 2 === data.length % 2 ? d.label : ""}
          </span>
        ))}
      </div>

      {/* Versão em tabela para leitores de tela */}
      <table className="sr-only">
        <caption>{seriesName}</caption>
        <thead>
          <tr>
            <th scope="col">Dia</th>
            <th scope="col">{seriesName}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.label}>
              <td>{d.label}</td>
              <td>{format(d.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
