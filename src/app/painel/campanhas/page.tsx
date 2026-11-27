import { ArrowRight, CalendarClock, CircleCheck, Megaphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CampaignCover } from "@/components/campaigns/campaign-cover";
import { CampaignStatus } from "@/components/campaigns/campaign-status";
import { DashboardSkeleton, RedeBadge } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { Progress } from "@/components/ui/progress";
import { requireUser } from "@/lib/auth/session";
import { listarCampanhas, minhasParticipacoes, motivoFechada } from "@/lib/campaigns/data";
import { formatDateBR } from "@/lib/dates";
import { formatBRL, formatNumber, formatRate } from "@/lib/format";

export const metadata: Metadata = { title: "Campanhas disponíveis" };

export default function CampanhasPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Campanhas />
    </Suspense>
  );
}

async function Campanhas() {
  const user = await requireUser();
  const [campanhas, participacoes] = await Promise.all([listarCampanhas(), minhasParticipacoes()]);

  return (
    <>
      <PageHeader
        title="Campanhas disponíveis"
        description="Conheça as campanhas, a remuneração e as regras. Participar é gratuito."
      />

      {user.isDemo && <DemoBanner className="mb-6">Campanhas fictícias do modo demonstração.</DemoBanner>}

      {campanhas.length === 0 ? (
        <Card className="flex flex-col items-center py-14 text-center">
          <Megaphone aria-hidden className="h-8 w-8 text-ink-500" />
          <p className="mt-3 font-semibold">Nenhuma campanha publicada ainda</p>
          <p className="mt-1 text-sm text-ink-400">Assim que o administrador publicar, ela aparece aqui.</p>
        </Card>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {campanhas.map((c, i) => {
            const restante = c.orcamentoTotalCentavos - c.orcamentoComprometidoCentavos;
            const participa = participacoes.get(c.id)?.situacao === "ativa";
            const motivo = motivoFechada(c);
            return (
              <li key={c.id}>
                <Link
                  href={`/painel/campanhas/${c.id}`}
                  className="surface group flex h-full flex-col overflow-hidden transition-colors hover:border-gold-600/70"
                >
                  <CampaignCover url={c.capaUrl} nome={c.nome} priority={i < 3} />
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <CampaignStatus status={c.status} />
                      {participa && (
                        <Badge tone="gold">
                          <CircleCheck aria-hidden className="h-3 w-3" /> Participando
                        </Badge>
                      )}
                    </div>
                    <h2 className="mt-3 font-display text-lg font-semibold leading-snug">{c.nome}</h2>
                    {c.descricao && <p className="mt-1 line-clamp-2 text-sm text-ink-400">{c.descricao}</p>}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {c.redes.map((r) => (
                        <RedeBadge key={r} rede={r} />
                      ))}
                    </div>
                    <p className="mt-4 text-sm font-semibold text-gold-300">{formatRate(c.valorCentavos, c.viewsPorLote)}</p>
                    <p className="text-xs text-ink-400">Meta mínima: {formatNumber(c.metaMinimaViews)} views</p>

                    {/* Orçamento só faz sentido enquanto a campanha pode pagar */}
                    {c.status !== "encerrada" && (
                      <div className="mt-4">
                        <div className="mb-1.5 flex justify-between text-xs text-ink-400">
                          <span>Orçamento disponível</span>
                          <span className="tabular">{restante > 0 ? formatBRL(restante) : "Esgotado"}</span>
                        </div>
                        <Progress
                          value={restante / c.orcamentoTotalCentavos}
                          tone={restante <= 0 ? "danger" : restante / c.orcamentoTotalCentavos < 0.25 ? "warn" : "ok"}
                          label={`Orçamento disponível de ${c.nome}`}
                        />
                      </div>
                    )}
                    {motivo && c.status === "ativa" && <p className="mt-3 text-xs text-warn-400">{motivo}</p>}

                    <div className="mt-auto flex items-center justify-between pt-5 text-xs text-ink-400">
                      <span className="flex items-center gap-1.5">
                        <CalendarClock aria-hidden className="h-3.5 w-3.5" />
                        {formatDateBR(c.inicio)} a {formatDateBR(c.fim)}
                      </span>
                      <span className="flex items-center gap-1 font-semibold text-gold-400 group-hover:text-gold-300">
                        Ver campanha <ArrowRight aria-hidden className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
