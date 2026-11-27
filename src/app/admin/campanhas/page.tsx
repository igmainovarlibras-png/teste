import { ArrowRight, Clapperboard, Megaphone, Plus, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FormMessage } from "@/components/auth/form-message";
import { CampaignCover } from "@/components/campaigns/campaign-cover";
import { CampaignStatus } from "@/components/campaigns/campaign-status";
import { DashboardSkeleton, RedeBadge } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { Progress } from "@/components/ui/progress";
import { requireAdmin } from "@/lib/auth/session";
import { listarCampanhasAdmin, type SituacaoCampanha } from "@/lib/campaigns/admin";
import { formatDateBR } from "@/lib/dates";
import { formatBRL, formatRate } from "@/lib/format";

export const metadata: Metadata = { title: "Campanhas" };

const RESUMO: { status: SituacaoCampanha; label: string }[] = [
  { status: "rascunho", label: "Rascunhos" },
  { status: "ativa", label: "Abertas" },
  { status: "pausada", label: "Pausadas" },
  { status: "encerrada", label: "Encerradas" },
];

export default function AdminCampanhasPage({ searchParams }: PageProps<"/admin/campanhas">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Campanhas searchParams={searchParams} />
    </Suspense>
  );
}

async function Campanhas({ searchParams }: { searchParams: PageProps<"/admin/campanhas">["searchParams"] }) {
  const user = await requireAdmin();
  const [campanhas, sp] = await Promise.all([listarCampanhasAdmin(), searchParams]);

  return (
    <>
      <PageHeader
        title="Campanhas"
        description="Crie, publique e acompanhe as campanhas. Rascunhos só você vê."
        actions={
          <ButtonLink href="/admin/campanhas/nova">
            <Plus aria-hidden className="h-4 w-4" /> Nova campanha
          </ButtonLink>
        }
      />

      {user.isDemo && (
        <DemoBanner className="mb-4">Campanhas fictícias. No modo demonstração nada é salvo.</DemoBanner>
      )}
      {sp.excluida === "1" && (
        <div className="mb-4">
          <FormMessage tone="ok">Rascunho excluído.</FormMessage>
        </div>
      )}

      <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {RESUMO.map((r) => (
          <div key={r.status} className="surface px-4 py-3">
            <dt className="text-xs uppercase tracking-wider text-ink-400">{r.label}</dt>
            <dd className="mt-1 font-display text-2xl font-bold tabular">
              {campanhas.filter((c) => c.status === r.status).length}
            </dd>
          </div>
        ))}
      </dl>

      {campanhas.length === 0 ? (
        <Card className="flex flex-col items-center py-14 text-center">
          <Megaphone aria-hidden className="h-8 w-8 text-ink-500" />
          <p className="mt-3 font-semibold">Nenhuma campanha criada ainda</p>
          <p className="mt-1 max-w-sm text-sm text-ink-400">
            Crie a primeira: ela começa como rascunho e só aparece para os editores quando você publicar.
          </p>
          <ButtonLink href="/admin/campanhas/nova" className="mt-5">
            <Plus aria-hidden className="h-4 w-4" /> Criar campanha
          </ButtonLink>
        </Card>
      ) : (
        <Card className="p-0 sm:p-0">
          {/* relative: segura dentro da rolagem até o texto escondido de leitor de tela */}
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-ink-700 text-xs uppercase tracking-wider text-ink-400">
                <tr>
                  <th scope="col" className="min-w-[17rem] px-5 py-3 font-medium sm:px-6">Campanha</th>
                  <th scope="col" className="px-3 py-3 font-medium">Situação</th>
                  <th scope="col" className="px-3 py-3 font-medium">Remuneração</th>
                  <th scope="col" className="px-3 py-3 font-medium">Período</th>
                  <th scope="col" className="w-[16%] px-3 py-3 font-medium">Orçamento restante</th>
                  <th scope="col" className="px-3 py-3 text-center font-medium">
                    <Users aria-label="Participantes" className="mx-auto h-4 w-4" />
                  </th>
                  <th scope="col" className="px-3 py-3 text-center font-medium">
                    <Clapperboard aria-label="Vídeos" className="mx-auto h-4 w-4" />
                  </th>
                  <th scope="col" className="px-5 py-3 sm:px-6">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {campanhas.map((c) => {
                  const restante = c.orcamentoTotalCentavos - c.orcamentoComprometidoCentavos;
                  const fracao = restante / c.orcamentoTotalCentavos;
                  return (
                    <tr key={c.id} className="hover:bg-ink-800/50">
                      <td className="px-5 py-3 sm:px-6">
                        <div className="flex items-center gap-3">
                          <CampaignCover url={c.capaUrl} nome={c.nome} className="w-20 shrink-0 rounded-lg" />
                          <div className="min-w-0">
                            <Link
                              href={`/admin/campanhas/${c.id}`}
                              className="line-clamp-2 font-medium text-ink-100 hover:text-gold-300"
                            >
                              {c.nome}
                            </Link>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {c.redes.map((r) => (
                                <RedeBadge key={r} rede={r} />
                              ))}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <CampaignStatus status={c.status} />
                      </td>
                      <td className="px-3 py-3 text-ink-300">{formatRate(c.valorCentavos, c.viewsPorLote)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-ink-300">
                        {formatDateBR(c.inicio)}
                        <span className="block text-xs text-ink-400">até {formatDateBR(c.fim)}</span>
                      </td>
                      <td className="px-3 py-3">
                        <p className="mb-1.5 text-xs text-ink-300 tabular">{formatBRL(restante)}</p>
                        <Progress
                          value={fracao}
                          tone={fracao <= 0 ? "danger" : fracao < 0.25 ? "warn" : "gold"}
                          label={`Orçamento restante de ${c.nome}`}
                        />
                      </td>
                      <td className="px-3 py-3 text-center tabular">{c.participantes}</td>
                      <td className="px-3 py-3 text-center tabular">{c.videos}</td>
                      <td className="px-5 py-3 text-right sm:px-6">
                        <Link
                          href={`/admin/campanhas/${c.id}`}
                          className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-semibold text-gold-400 hover:text-gold-300"
                        >
                          Gerenciar <ArrowRight aria-hidden className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
