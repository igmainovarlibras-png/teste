import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type BadgeTone = "neutral" | "gold" | "ok" | "info" | "warn" | "danger";

const tones: Record<BadgeTone, string> = {
  neutral: "border-ink-600 bg-ink-800 text-ink-300",
  gold: "border-gold-600/50 bg-gold-900 text-gold-300",
  ok: "border-ok-400/30 bg-ok-900 text-ok-400",
  info: "border-info-400/30 bg-info-900 text-info-400",
  warn: "border-warn-400/30 bg-warn-900 text-warn-400",
  danger: "border-danger-400/30 bg-danger-900 text-danger-400",
};

export function Badge({
  tone = "neutral",
  children,
  className,
  dot = false,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium",
        tones[tone],
        className,
      )}
    >
      {dot && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
