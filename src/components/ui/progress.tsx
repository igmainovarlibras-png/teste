import { cn } from "@/lib/cn";

/** Barra de progresso acessível (0 a 1). */
export function Progress({
  value,
  label,
  tone = "gold",
  className,
}: {
  value: number;
  label: string;
  tone?: "gold" | "ok" | "warn" | "danger";
  className?: string;
}) {
  const pct = Math.min(100, Math.max(0, value * 100));
  const fill = {
    gold: "bg-gradient-to-r from-gold-600 to-gold-300",
    ok: "bg-ok-400",
    warn: "bg-warn-400",
    danger: "bg-danger-400",
  }[tone];

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-ink-700", className)}
    >
      <div className={cn("h-full rounded-full", fill)} style={{ width: `${pct}%` }} />
    </div>
  );
}
