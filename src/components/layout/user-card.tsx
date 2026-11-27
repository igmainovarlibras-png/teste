import { ArrowLeftRight, LogOut } from "lucide-react";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { sair } from "@/lib/auth/actions";
import type { Area } from "./nav-config";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

/** Cartão do usuário no rodapé do menu (lê a sessão → fica dentro de <Suspense>). */
export async function UserCard({ area }: { area: Area }) {
  const user = await getCurrentUser();
  if (!user) return null;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 rounded-xl px-2 py-2">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-gold-600/50 bg-gold-900 text-xs font-bold text-gold-300">
          {initials(user.name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink-100">{user.name}</p>
          <p className="truncate text-xs text-ink-400">
            {user.role === "admin" ? "Administrador" : "Editor"}
            {user.isDemo && " · demonstração"}
          </p>
        </div>
      </div>

      <div className="flex gap-2">
        {user.role === "admin" && (
          <Link
            href={area === "admin" ? "/painel" : "/admin"}
            className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-ink-700 text-xs text-ink-300 hover:border-gold-600 hover:text-ink-100"
          >
            <ArrowLeftRight aria-hidden className="h-3.5 w-3.5" />
            {area === "admin" ? "Área do editor" : "Painel admin"}
          </Link>
        )}
        <form action={sair} className="flex-1">
          <button
            type="submit"
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-ink-700 text-xs text-ink-300 hover:border-danger-400/60 hover:text-danger-400"
          >
            <LogOut aria-hidden className="h-3.5 w-3.5" />
            Sair
          </button>
        </form>
      </div>
    </div>
  );
}

export function UserCardSkeleton() {
  return (
    <div className="flex items-center gap-3 px-2 py-2" aria-hidden>
      <span className="h-9 w-9 animate-pulse rounded-full bg-ink-800" />
      <div className="flex-1 space-y-1.5">
        <span className="block h-3 w-28 animate-pulse rounded bg-ink-800" />
        <span className="block h-2.5 w-16 animate-pulse rounded bg-ink-800" />
      </div>
    </div>
  );
}
