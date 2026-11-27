import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CampaignStatus } from "@/components/campaigns/campaign-status";
import { DashboardSkeleton, RedeBadge } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { requireUser } from "@/lib/auth/session";
import { listarCampanhas } from "@/lib/campaigns/data";
import { formatDateBR } from "@/lib/demo/shared";
import { formatBRL, formatNumber, formatRate } from "@/lib/format";

export const metadata: Metadata = { title: "Detalhes dos anúncios" };

export default function AnunciosPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Anuncios />
    </Suspense>
  );
}

/** Informações públicas de remuneração de todas as campanhas — aberto a todos os usuários logados. */
async function Anuncios() {
  const user = await requireUser();
  const campanhas = await listarCampanhas();

  return (
    <>
      <PageHeader
        title="Detalhes dos anúncios"
        description="Compare valores, metas, limites e prazos de todas as campanhas."
      />
      {user.isDemo && <DemoBanner className="mb-6">Campanhas fictícias do modo demonstração.</DemoBanner>}

      <Card>
        {campanhas.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-400">Nenhuma campanha publicada ainda.</p>
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-ink-700 text-xs uppercase tracking-wider text-ink-400">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Campanha</th>
                  <th scope="col" className="px-3 py-3 font-medium">Valor</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Meta mínima</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Limite por editor</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Orçamento restante</th>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Período</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {campanhas.map((c) => (
                  <tr key={c.id} className="hover:bg-ink-800/50">
                    <td className="px-5 py-3 sm:px-6">
                      <div className="flex items-center gap-2">
                        <CampaignStatus status={c.status} />
                        <Link href={`/painel/campanhas/${c.id}`} className="font-medium text-ink-100 hover:text-gold-300">
                          {c.nome}
                        </Link>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {c.redes.map((r) => (
                          <RedeBadge key={r} rede={r} />
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-semibold text-gold-300">{formatRate(c.valorCentavos, c.viewsPorLote)}</td>
                    <td className="px-3 py-3 text-right tabular">{formatNumber(c.metaMinimaViews)} views</td>
                    <td className="px-3 py-3 text-right tabular">
                      {c.limiteIndividualCentavos ? formatBRL(c.limiteIndividualCentavos) : "Sem limite"}
                    </td>
                    <td className="px-3 py-3 text-right tabular">
                      {formatBRL(c.orcamentoTotalCentavos - c.orcamentoComprometidoCentavos)}
                    </td>
                    <td className="px-5 py-3 text-ink-300 sm:px-6">
                      {formatDateBR(c.inicio)} – {formatDateBR(c.fim)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="mt-4 text-xs text-ink-500">
        Todos que cumprem os requisitos recebem, proporcionalmente às views válidas. O ranking é só incentivo.
      </p>
    </>
  );
}
