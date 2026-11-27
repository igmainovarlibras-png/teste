/**
 * Formatação para o padrão brasileiro.
 * Todo valor em dinheiro do sistema é guardado em CENTAVOS (inteiro),
 * nunca em número decimal — isso evita erros de arredondamento.
 */

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const inteiro = new Intl.NumberFormat("pt-BR");
const compacto = new Intl.NumberFormat("pt-BR", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function formatBRL(centavos: number): string {
  return brl.format(centavos / 100);
}

export function formatNumber(n: number): string {
  return inteiro.format(n);
}

export function formatCompact(n: number): string {
  return compacto.format(n);
}

export function formatPercent(fracao: number): string {
  return `${Math.round(fracao * 100)}%`;
}

/** "R$ 10 a cada 10 mil views" */
export function formatRate(valorCentavos: number, viewsPorLote: number): string {
  return `${formatBRL(valorCentavos)} a cada ${formatCompact(viewsPorLote)} views`;
}

export function daysUntil(isoDate: string, now: Date = new Date()): number {
  const diff = new Date(isoDate).getTime() - now.getTime();
  return Math.max(0, Math.ceil(diff / 86_400_000));
}
