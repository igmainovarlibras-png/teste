import { Construction, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "./app-shell";

/**
 * Página de seção que ainda será construída. A aba é navegável (não é bloqueio
 * de assinatura): só explica o que vai aparecer aqui.
 */
export function ComingSoon({
  icon: Icon,
  title,
  description,
  items,
  note,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  items: string[];
  note?: ReactNode;
}) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <Card>
        <div className="flex items-start gap-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-ink-600 bg-ink-800 text-gold-300">
            <Icon aria-hidden className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-info-400">
              <Construction aria-hidden className="h-3.5 w-3.5" /> Chega na próxima etapa
            </p>
            <p className="mt-2 text-sm text-ink-300">Nesta seção você vai encontrar:</p>
            <ul className="mt-3 space-y-2">
              {items.map((item) => (
                <li key={item} className="flex items-start gap-2 text-sm text-ink-200">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-400" />
                  {item}
                </li>
              ))}
            </ul>
            {note && <p className="mt-4 text-xs text-ink-400">{note}</p>}
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          <ButtonLink href="/painel/campanhas" variant="secondary">
            Explorar campanhas
          </ButtonLink>
          <ButtonLink href="/painel" variant="ghost">
            Voltar ao dashboard
          </ButtonLink>
        </div>
      </Card>
    </>
  );
}
