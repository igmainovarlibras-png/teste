import { FlaskConical } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Faixa obrigatória em toda tela que mostra dados fictícios.
 * Nunca remova enquanto a tela não estiver ligada ao banco real.
 */
export function DemoBanner({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div
      role="note"
      className={cn(
        "flex items-start gap-3 rounded-xl border border-dashed border-info-400/40 bg-info-900/60 px-4 py-3 text-sm text-info-400",
        className,
      )}
    >
      <FlaskConical aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
      <p>
        <strong className="font-semibold">Dados demonstrativos.</strong>{" "}
        {children ?? "Todos os números desta tela são fictícios e servem só para visualizar o layout."}
      </p>
    </div>
  );
}

/** Etiqueta pequena "DEMO" para colocar ao lado de títulos. */
export function DemoTag({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border border-dashed border-info-400/50 px-1.5 py-px text-[10px] font-bold uppercase tracking-widest text-info-400",
        className,
      )}
    >
      Demo
    </span>
  );
}
