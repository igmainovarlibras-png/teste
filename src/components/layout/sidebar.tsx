"use client";

import { Lock, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/cn";
import { NAV_BY_AREA, type Area } from "./nav-config";

/**
 * Menu lateral.
 * - Computador (≥1024px): fixo à esquerda.
 * - Celular/tablet: barra no topo + gaveta que desliza ao tocar no ☰.
 */
export function Sidebar({ area, footer }: { area: Area; footer: ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  // Esc fecha; trava a rolagem do fundo enquanto a gaveta está aberta.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  return (
    <>
      {/* Barra superior (só celular/tablet) */}
      <div className="fixed inset-x-0 top-0 z-30 flex h-16 items-center justify-between border-b border-ink-700/70 bg-ink-950/85 px-4 backdrop-blur-md lg:hidden">
        <Logo size="sm" withCompany={false} />
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="grid h-10 w-10 place-items-center rounded-xl border border-ink-700 bg-ink-850 text-ink-200 hover:border-gold-600"
          aria-label="Abrir menu"
          aria-expanded={open}
          aria-controls="menu-lateral"
        >
          <Menu aria-hidden className="h-5 w-5" />
        </button>
      </div>

      {/* Fundo escuro atrás da gaveta (celular) */}
      <div
        aria-hidden
        onClick={close}
        className={cn(
          "fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-200 lg:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />

      <aside
        id="menu-lateral"
        aria-label={area === "admin" ? "Menu administrativo" : "Menu do editor"}
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[18rem] max-w-[85vw] flex-col border-r border-ink-700/70 bg-ink-900",
          "transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-20 shrink-0 items-center justify-between px-5">
          <Logo size="sm" />
          <button
            type="button"
            onClick={close}
            className="grid h-9 w-9 place-items-center rounded-lg text-ink-400 hover:bg-ink-800 hover:text-ink-100 lg:hidden"
            aria-label="Fechar menu"
          >
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>

        {area === "admin" && (
          <div className="mx-5 mb-2 rounded-lg border border-gold-700/60 bg-gold-900/60 px-3 py-1.5 text-center text-[11px] font-semibold uppercase tracking-[0.2em] text-gold-300">
            Painel administrativo
          </div>
        )}

        {/* Em páginas com endereço variável (ex.: /painel/campanhas/<id>) o Next.js
            só descobre o caminho na hora do acesso: por isso o Suspense. */}
        <Suspense fallback={<SidebarNav area={area} pathname={null} onNavigate={close} />}>
          <ActiveSidebarNav area={area} onNavigate={close} />
        </Suspense>

        <div className="shrink-0 border-t border-ink-700/70 p-3" onClick={close}>
          {footer}
        </div>
      </aside>
    </>
  );
}

function ActiveSidebarNav({ area, onNavigate }: { area: Area; onNavigate: () => void }) {
  const pathname = usePathname();
  return <SidebarNav area={area} pathname={pathname} onNavigate={onNavigate} />;
}

function isActive(href: string, pathname: string | null) {
  if (!pathname) return false;
  if (pathname === href) return true;
  // Páginas internas (ex.: detalhe da campanha) acendem o item de origem.
  const raiz = href === "/painel" || href === "/admin";
  return !raiz && pathname.startsWith(`${href}/`);
}

function SidebarNav({ area, pathname, onNavigate }: { area: Area; pathname: string | null; onNavigate: () => void }) {
  const groups = NAV_BY_AREA[area];
  return (
    <nav className="flex-1 overflow-y-auto px-3 pb-4 pt-2 [scrollbar-color:var(--color-ink-700)_transparent] [scrollbar-width:thin]">
      {groups.map((group) => (
        <div key={group.title} className="mb-5">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-500">{group.title}</p>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = isActive(item.href, pathname);
              const Icon = item.icon;
              const inner = (
                <>
                  <Icon
                    aria-hidden
                    className={cn("h-[18px] w-[18px] shrink-0", active ? "text-gold-400" : "text-ink-400")}
                  />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {!item.ready && (
                    <>
                      <Lock aria-hidden className="h-3.5 w-3.5 shrink-0 text-ink-600" />
                      <span className="sr-only">(em breve)</span>
                    </>
                  )}
                </>
              );
              const classes = cn(
                "relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors",
                active
                  ? "bg-gradient-to-r from-gold-900 to-transparent font-semibold text-gold-200 before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-gold-400"
                  : item.ready
                    ? "text-ink-300 hover:bg-ink-800 hover:text-ink-100"
                    : "cursor-not-allowed text-ink-500",
              );

              return (
                <li key={item.href}>
                  {item.ready ? (
                    <Link
                      href={item.href}
                      className={classes}
                      aria-current={active ? "page" : undefined}
                      onClick={onNavigate}
                    >
                      {inner}
                    </Link>
                  ) : (
                    <span className={classes} aria-disabled="true">
                      {inner}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {/* Legenda só aparece se ainda houver seção em construção neste menu (hoje: só no admin). */}
      {groups.some((g) => g.items.some((i) => !i.ready)) && (
        <p className="flex items-center gap-2 px-3 text-[11px] text-ink-500">
          <Lock aria-hidden className="h-3 w-3" /> Liberado nas próximas etapas
        </p>
      )}
    </nav>
  );
}
