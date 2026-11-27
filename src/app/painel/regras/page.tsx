import { BadgeCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CampaignStatus } from "@/components/campaigns/campaign-status";
import { DashboardSkeleton } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { Card, CardHeader } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { requireUser } from "@/lib/auth/session";
import { listarCampanhas } from "@/lib/campaigns/data";

export const metadata: Metadata = { title: "Regras e requisitos" };

const REGRAS_GERAIS = [
  "A plataforma é 100% gratuita: cadastro, campanhas, vídeos originais e envio de publicações não custam nada.",
  "Você recebe por views VÁLIDAS, proporcionalmente ao valor de cada campanha — não precisa ficar em primeiro lugar.",
  "Cada campanha tem meta mínima de views, limite por editor e orçamento máximo.",
  "Views compradas, bots ou conteúdo fora das regras são recusados na validação.",
  "Seus ganhos, publicações e histórico ficam sempre guardados.",
];

export default function RegrasPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Regras />
    </Suspense>
  );
}

/** Regras gerais + regras de cada campanha — informação pública, aberta a todos. */
async function Regras() {
  const user = await requireUser();
  const campanhas = await listarCampanhas();

  return (
    <>
      <PageHeader title="Regras e requisitos" description="Tudo o que você precisa saber antes de postar." />

      <Card className="mb-6">
        <CardHeader title="Regras da plataforma" />
        <ul className="space-y-2.5">
          {REGRAS_GERAIS.map((r) => (
            <li key={r} className="flex items-start gap-2.5 text-sm text-ink-200">
              <BadgeCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
              {r}
            </li>
          ))}
        </ul>
      </Card>

      <h2 className="mb-4 font-display text-lg font-semibold">Por campanha</h2>
      {user.isDemo && <DemoBanner className="mb-4">Campanhas fictícias do modo demonstração.</DemoBanner>}
      {campanhas.length === 0 ? (
        <Card className="py-10 text-center text-sm text-ink-400">Nenhuma campanha publicada ainda.</Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {campanhas.map((c) => (
            <Card key={c.id}>
              <div className="mb-4 flex items-center gap-2">
                <CampaignStatus status={c.status} />
                <Link href={`/painel/campanhas/${c.id}`} className="font-display font-semibold hover:text-gold-300">
                  {c.nome}
                </Link>
              </div>
              <dl className="space-y-3 text-sm">
                <div>
                  <dt className="text-xs uppercase tracking-wider text-ink-400">Regras</dt>
                  <dd className="mt-1 whitespace-pre-line text-ink-200">{c.regras || "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-ink-400">Requisitos</dt>
                  <dd className="mt-1 whitespace-pre-line text-ink-200">{c.requisitos || "—"}</dd>
                </div>
              </dl>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
