import { Suspense, type ReactNode } from "react";
import type { Area } from "./nav-config";
import { Sidebar } from "./sidebar";
import { UserCard, UserCardSkeleton } from "./user-card";

/** Estrutura das áreas logadas: menu lateral + conteúdo. */
export function AppShell({ area, children }: { area: Area; children: ReactNode }) {
  return (
    <div className="min-h-dvh lg:pl-[18rem]">
      <Sidebar
        area={area}
        footer={
          <Suspense fallback={<UserCardSkeleton />}>
            <UserCard area={area} />
          </Suspense>
        }
      />
      <main id="conteudo" className="mx-auto w-full max-w-[90rem] px-4 pb-16 pt-24 sm:px-6 lg:px-10 lg:pt-10">
        {children}
      </main>
    </div>
  );
}

/** Cabeçalho padrão das páginas internas. */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2">{eyebrow}</div>}
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink-100 sm:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-ink-400 sm:text-base">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
