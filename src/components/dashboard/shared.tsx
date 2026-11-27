import { Badge } from "@/components/ui/badge";
import { REDE_LABEL, type Rede } from "@/lib/demo/shared";

export function RedeBadge({ rede }: { rede: Rede }) {
  return <Badge tone="neutral">{REDE_LABEL[rede]}</Badge>;
}

/** Esqueleto exibido enquanto a sessão é verificada. */
export function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Carregando painel" className="space-y-6">
      <div className="space-y-2">
        <div className="h-4 w-24 animate-pulse rounded bg-ink-800" />
        <div className="h-8 w-72 max-w-full animate-pulse rounded bg-ink-800" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="surface h-[118px] animate-pulse" />
        ))}
      </div>
      <div className="surface h-72 animate-pulse" />
    </div>
  );
}
