import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** "Pílula" de filtro (link que mantém os outros filtros). */
export function FilterChip({ href, ativo, children }: { href: string; ativo: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={ativo ? "page" : undefined}
      className={cn(
        "rounded-full border px-3 py-1.5 text-sm transition-colors",
        ativo ? "border-gold-500 bg-gold-900/50 text-gold-200" : "border-ink-700 text-ink-300 hover:border-ink-600 hover:text-ink-100",
      )}
    >
      {children}
    </Link>
  );
}

/** Campo de data de filtro (usado dentro de um <Form> de busca). */
export function FilterDate({ label, name, valor }: { label: string; name: string; valor: string }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={`filtro-${name}`} className="block text-xs font-medium uppercase tracking-wider text-ink-400">
        {label}
      </label>
      <input
        id={`filtro-${name}`}
        name={name}
        type="date"
        defaultValue={valor}
        className="h-11 w-full min-w-0 rounded-xl border border-ink-700 bg-ink-900 px-3 text-[16px] text-ink-100 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/25 sm:text-sm"
      />
    </div>
  );
}

/** Caixa de seleção de filtro (usada dentro de um <Form> de busca). */
export function FilterSelect({
  label,
  name,
  valor,
  children,
}: {
  label: string;
  name: string;
  valor?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={`filtro-${name}`} className="block text-xs font-medium uppercase tracking-wider text-ink-400">
        {label}
      </label>
      <select
        id={`filtro-${name}`}
        name={name}
        defaultValue={valor ?? ""}
        className="h-11 w-full min-w-0 rounded-xl border border-ink-700 bg-ink-900 px-3 text-[16px] text-ink-100 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/25 sm:text-sm"
      >
        {children}
      </select>
    </div>
  );
}
