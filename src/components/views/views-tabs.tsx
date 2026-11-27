import { BarChart3, ClipboardCheck } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";

/** Abas da área de visualizações do admin. */
export function ViewsTabs({ ativa }: { ativa: "conferencia" | "graficos" }) {
  const abas = [
    { id: "conferencia", href: "/admin/visualizacoes", label: "Conferência", icon: ClipboardCheck },
    { id: "graficos", href: "/admin/visualizacoes/graficos", label: "Gráficos", icon: BarChart3 },
  ] as const;
  return (
    <nav aria-label="Visualizações" className="mb-6 flex gap-1 border-b border-ink-700">
      {abas.map((a) => (
        <Link
          key={a.id}
          href={a.href}
          aria-current={a.id === ativa ? "page" : undefined}
          className={cn(
            "-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors",
            a.id === ativa ? "border-gold-400 text-gold-200" : "border-transparent text-ink-400 hover:text-ink-100",
          )}
        >
          <a.icon aria-hidden className="h-4 w-4" />
          {a.label}
        </Link>
      ))}
    </nav>
  );
}
