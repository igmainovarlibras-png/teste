import { Banknote, Coins, FileChartColumn } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";

/** Abas da área financeira do admin. */
export function FinanceTabs({ ativa }: { ativa: "ganhos" | "saques" | "relatorios" }) {
  const abas = [
    { id: "ganhos", href: "/admin/ganhos", label: "Ganhos", icon: Coins },
    { id: "saques", href: "/admin/saques", label: "Saques", icon: Banknote },
    { id: "relatorios", href: "/admin/relatorios", label: "Relatórios", icon: FileChartColumn },
  ] as const;
  return (
    <nav aria-label="Financeiro" className="mb-6 flex gap-1 border-b border-ink-700">
      {abas.map((a) => (
        <Link
          key={a.id}
          href={a.href}
          aria-current={a.id === ativa ? "page" : undefined}
          className={cn(
            "-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors sm:px-4",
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
