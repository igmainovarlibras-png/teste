import { ArrowLeft, Download, Film, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { CampaignCover } from "@/components/campaigns/campaign-cover";
import { JoinCampaign } from "@/components/campaigns/join-campaign";
import { CampaignStatus } from "@/components/campaigns/campaign-status";
import { DashboardSkeleton, RedeBadge } from "@/components/dashboard/shared";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { Progress } from "@/components/ui/progress";
import { requireUser } from "@/lib/auth/session";
import { formatBytes } from "@/lib/campaigns/arquivos";
import { buscarCampanha, listarMateriais, minhasParticipacoes, motivoFechada } from "@/lib/campaigns/data";
import { formatDateBR } from "@/lib/dates";
import { formatBRL, formatNumber, formatRate } from "@/lib/format";

export const metadata: Metadata = { title: "Campanha" };

export default function CampanhaPage({ params }: PageProps<"/painel/campanhas/[id]">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Campanha params={params} />
    </Suspense>
  );
}

async function Campanha({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const campanha = await buscarCampanha(id);
  if (!campanha) notFound();

  const [materiais, participacoes] = await Promise.all([listarMateriais(campanha.id), minhasParticipacoes()]);
  const restante = campanha.orcamentoTotalCentavos - campanha.orcamentoComprometidoCentavos;
  const motivo = motivoFechada(campanha);

  return (
    <>
      <Link
        href="/painel/campanhas"
        className="mb-5 inline-flex items-center gap-1.5 text-sm text-ink-400 hover:text-ink-100"
      >
        <ArrowLeft aria-hidden className="h-4 w-4" /> Todas as campanhas
      </Link>

      {user.isDemo && <DemoBanner className="mb-5">Campanha fictícia do modo demonstração.</DemoBanner>}

      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        {/* Informações públicas (vitrine) */}
        <div className="min-w-0 space-y-6">
          <CampaignCover url={campanha.capaUrl} nome={campanha.nome} className="rounded-2xl border border-ink-700" priority />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CampaignStatus status={campanha.status} />
              {campanha.redes.map((r) => (
                <RedeBadge key={r} rede={r} />
              ))}
            </div>
            <h1 className="mt-3 font-display text-2xl font-bold tracking-tight sm:text-3xl">{campanha.nome}</h1>
            {campanha.descricao && <p className="mt-2 max-w-2xl text-ink-300">{campanha.descricao}</p>}
          </div>

          <Card>
            <CardHeader title="Remuneração" description="Todos que cumprem os requisitos recebem — o ranking é só incentivo." />
            <dl className="grid gap-4 sm:grid-cols-2">
              <Info label="Valor" valor={formatRate(campanha.valorCentavos, campanha.viewsPorLote)} destaque />
              <Info label="Meta mínima" valor={`${formatNumber(campanha.metaMinimaViews)} views válidas`} />
              <Info
                label="Limite por editor"
                valor={campanha.limiteIndividualCentavos ? formatBRL(campanha.limiteIndividualCentavos) : "Sem limite"}
              />
              <Info label="Período" valor={`${formatDateBR(campanha.inicio)} a ${formatDateBR(campanha.fim)}`} />
            </dl>
            <div className="mt-5">
              <div className="mb-1.5 flex justify-between text-xs text-ink-400">
                <span>Orçamento restante</span>
                <span className="tabular">
                  {formatBRL(restante)} de {formatBRL(campanha.orcamentoTotalCentavos)}
                </span>
              </div>
              <Progress
                value={restante / campanha.orcamentoTotalCentavos}
                tone={restante / campanha.orcamentoTotalCentavos < 0.25 ? "warn" : "ok"}
                label="Orçamento restante da campanha"
              />
            </div>
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader title="Regras" />
              <p className="whitespace-pre-line text-sm text-ink-300">{campanha.regras || "—"}</p>
            </Card>
            <Card>
              <CardHeader title="Requisitos" />
              <p className="whitespace-pre-line text-sm text-ink-300">{campanha.requisitos || "—"}</p>
            </Card>
          </div>

          {/* Materiais exclusivos */}
          <Card>
            <CardHeader
              title="Vídeos originais"
              description="Liberados de graça para quem participa da campanha."
              action={materiais.estado !== "liberado" ? <Badge tone="gold">Para participantes</Badge> : undefined}
            />
            {materiais.estado === "precisa_participar" ? (
              <Bloqueio icone={<Users aria-hidden className="mx-auto h-6 w-6 text-gold-400" />} titulo="Participe para liberar">
                {motivo
                  ? "Esta campanha não está aceitando novos participantes, então os vídeos não podem ser liberados agora."
                  : "Clique em “Participar da campanha” e os vídeos originais aparecem aqui na hora."}
              </Bloqueio>
            ) : materiais.estado === "removido" ? (
              <Bloqueio icone={<Users aria-hidden className="mx-auto h-6 w-6 text-ink-400" />} titulo="Acesso encerrado">
                Sua participação nesta campanha foi encerrada, por isso os vídeos não estão mais disponíveis.
              </Bloqueio>
            ) : materiais.materiais.length === 0 ? (
              <p className="text-sm text-ink-400">Nenhum vídeo enviado ainda. Assim que a equipe enviar, eles aparecem aqui.</p>
            ) : (
              <>
                <ul className="divide-y divide-ink-700/60">
                  {materiais.materiais.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <span className="flex min-w-0 items-center gap-3">
                        <Film aria-hidden className="h-4 w-4 shrink-0 text-gold-400" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm">{m.titulo}</span>
                          {m.tamanhoBytes && <span className="text-xs text-ink-400">{formatBytes(m.tamanhoBytes)}</span>}
                        </span>
                      </span>
                      {m.url ? (
                        <a
                          href={m.url}
                          className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-gold-400 hover:text-gold-300"
                        >
                          <Download aria-hidden className="h-4 w-4" /> Baixar
                        </a>
                      ) : (
                        <span className="shrink-0 text-xs text-ink-500">{user.isDemo ? "arquivo demo" : "indisponível"}</span>
                      )}
                    </li>
                  ))}
                </ul>
                {!user.isDemo && (
                  <p className="mt-4 text-xs text-ink-400">Os links de download são pessoais e valem por 1 hora.</p>
                )}
              </>
            )}
          </Card>
        </div>

        {/* Participação */}
        {/* Em telas menores, a caixa de participação vem primeiro (logo abaixo do título da página). */}
        <aside className="order-first xl:order-none xl:sticky xl:top-10 xl:self-start">
          <Card>
            <CardHeader title="Participação" />
            <JoinCampaign
              campanhaId={campanha.id}
              participacao={participacoes.get(campanha.id) ?? null}
              motivoFechada={motivo}
            />
          </Card>
        </aside>
      </div>
    </>
  );
}

/** Quadro "bloqueado" no lugar da lista de vídeos. */
function Bloqueio({ icone, titulo, children }: { icone: ReactNode; titulo: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-gold-700/50 bg-ink-900 px-4 py-8 text-center">
      {icone}
      <p className="mt-2 text-sm font-semibold text-ink-200">{titulo}</p>
      <div className="mx-auto mt-1 max-w-md text-sm text-ink-400">{children}</div>
    </div>
  );
}

function Info({ label, valor, destaque = false }: { label: string; valor: string; destaque?: boolean }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-ink-400">{label}</dt>
      <dd className={destaque ? "mt-1 font-semibold text-gold-300" : "mt-1 font-semibold text-ink-100"}>{valor}</dd>
    </div>
  );
}
