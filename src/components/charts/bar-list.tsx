import { formatNumber } from "@/lib/format";

export type ItemBarra = { id: string; nome: string; valor: number; detalhe?: string; cor: string };

/**
 * Barras horizontais para COMPARAR um valor entre itens (ex.: campanhas).
 * Barras finas (≤ 24px), ponta arredondada, base reta, valor na ponta;
 * a cor acompanha o item (a mesma do gráfico de linhas), o texto nunca.
 */
export function BarList({ itens, titulo }: { itens: ItemBarra[]; titulo: string }) {
  const max = Math.max(1, ...itens.map((i) => i.valor));
  return (
    <figure>
      <ul className="space-y-3" aria-label={titulo}>
        {itens.map((i) => {
          const pct = (i.valor / max) * 100;
          return (
            <li key={i.id} title={`${i.nome}: ${formatNumber(i.valor)}${i.detalhe ? ` · ${i.detalhe}` : ""}`}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate text-ink-200">{i.nome}</span>
                <span className="shrink-0 font-semibold text-ink-100 tabular">{formatNumber(i.valor)}</span>
              </div>
              <div className="h-3 w-full rounded-r-[4px] bg-ink-800" aria-hidden>
                <div className="h-3 rounded-r-[4px]" style={{ width: `${Math.max(pct, i.valor > 0 ? 1 : 0)}%`, background: i.cor }} />
              </div>
              {i.detalhe && <p className="mt-0.5 text-xs text-ink-400">{i.detalhe}</p>}
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
