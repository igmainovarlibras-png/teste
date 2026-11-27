import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  highlight = false,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  /** Destaque dourado para o número mais importante da tela. */
  highlight?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "surface relative overflow-hidden p-4 sm:p-5",
        highlight && "border-gold-600/60 shadow-gold",
        className,
      )}
    >
      {highlight && (
        <div
          aria-hidden
          className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gold-500/10 blur-2xl"
        />
      )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wider text-ink-400">{label}</p>
        {Icon && (
          <span
            className={cn(
              "grid h-8 w-8 place-items-center rounded-lg border",
              highlight ? "border-gold-600/50 bg-gold-900 text-gold-300" : "border-ink-700 bg-ink-800 text-ink-300",
            )}
          >
            <Icon aria-hidden className="h-4 w-4" />
          </span>
        )}
      </div>
      <p
        className={cn(
          "tabular mt-3 font-display text-[1.3rem] font-bold leading-tight tracking-tight sm:text-[1.65rem]",
          highlight ? "text-gold-gradient" : "text-ink-100",
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-1.5 text-xs text-ink-400">{hint}</p>}
    </div>
  );
}
