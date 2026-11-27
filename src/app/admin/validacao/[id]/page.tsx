import { ArrowLeft, Eye, ExternalLink, History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DashboardSkeleton, RedeBadge } from "@/components/dashboard/shared";
import { ReviewActions } from "@/components/submissions/review-actions";
import { SubmissionStatus } from "@/components/submissions/submission-status";
import { Card, CardHeader } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { requireAdmin } from "@/lib/auth/session";
import { formatDataHoraBR } from "@/lib/dates";
import { formatNumber } from "@/lib/format";
import { BaseBox, ResolucoesHistory } from "@/components/views/base-pagavel";
import { PublicationViewsChart } from "@/components/views/publication-views-chart";
import { RegistrarViewsButton, ResolverDivergenciaButton } from "@/components/views/views-buttons";
import { ViewsHistory } from "@/components/views/views-history";
import { buscarPublicacaoAdmin } from "@/lib/submissions/admin";
import { ROTULO_PUBLICACAO } from "@/lib/submissions/status";
import { basePublicacaoAdmin, historicoVisualizacoes, resolucoesPublicacao } from "@/lib/views/admin";
import { ehVerificada } from "@/lib/views/regras";

export const metadata: Metadata = { title: "Publicação" };

type Props = PageProps<"/admin/validacao/[id]">;

export default function PublicacaoPage({ params }: Props) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Publicacao params={params} />
    </Suspense>
  );
}

async function Publicacao({ params }: Pick<Props, "params">) {
  const user = await requireAdmin();
  const { id } = await params;
  const dados = await buscarPublicacaoAdmin(id);
  if (!dados) notFound();
  const { publicacao: p, historico } = dados;
  const [leituras, base, resolucoes] = await Promise.all([
    historicoVisualizacoes(p.id),
    basePublicacaoAdmin(p.id),
    resolucoesPublicacao(p.id),
  ]);
  const ultimaInformada = leituras.find((l) => !ehVerificada(l.origem));
  const ultimaVerificada = leituras.find((l) => ehVerificada(l.origem));

  return (
    <>
      <Link href="/admin/validacao" className="mb-5 inline-flex items-center gap-1.5 text-sm text-ink-400 hover:text-ink-100">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Todas as publicações
      </Link>
      {user.isDemo && <DemoBanner className="mb-4">Publicação fictícia. No modo demonstração nada é salvo.</DemoBanner>}

      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <SubmissionStatus status={p.status} />
            <RedeBadge rede={p.rede} />
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold tracking-tight sm:text-3xl">{p.titulo}</h1>
          <p className="mt-1 text-sm text-ink-400">
            {p.campanha} · enviada por <span className="text-ink-200">{p.editor}</span>
            {p.email && <> ({p.email})</>} em {formatDataHoraBR(p.enviadaEm)}
          </p>
          <a
            href={p.link}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex max-w-full items-center gap-1.5 break-all text-sm font-semibold text-gold-400 hover:text-gold-300"
          >
            {p.link} <ExternalLink aria-hidden className="h-3.5 w-3.5 shrink-0" />
          </a>
        </div>
        <ReviewActions id={p.id} status={p.status} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Situação" />
          <p className="text-sm text-ink-300">{ROTULO_PUBLICACAO[p.status].explicacao}</p>
          {p.motivo && (
            <p className="mt-3 rounded-xl border border-danger-400/30 bg-danger-900 px-3.5 py-2.5 text-sm text-danger-400">
              <strong className="font-semibold">Motivo informado ao editor:</strong> {p.motivo}
            </p>
          )}
          {p.revisadaPor && p.revisadaEm && (
            <p className="mt-3 text-xs text-ink-400">
              Última avaliação por {p.revisadaPor} em {formatDataHoraBR(p.revisadaEm)}.
            </p>
          )}
        </Card>

        <Card id="visualizacoes" className="scroll-mt-24">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <Eye aria-hidden className="h-4 w-4 text-gold-400" /> Visualizações
              </span>
            }
            description="Informadas pelo editor (não contam), conferidas pela equipe e lidas por APIs oficiais. Nada é estimado e nada vira ganho sozinho."
            action={
              p.status === "aprovada" ? (
                <RegistrarViewsButton
                  id={p.id}
                  titulo={p.titulo}
                  informadas={ultimaInformada?.total ?? null}
                  comprovanteUrl={leituras.find((l) => l.comprovanteUrl)?.comprovanteUrl ?? null}
                />
              ) : undefined
            }
          />
          <div className="mb-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-ink-700 bg-ink-900 px-4 py-3">
              <p className="text-xs uppercase tracking-wider text-ink-400">Informadas</p>
              <p className="mt-1 font-display text-xl font-bold tabular">
                {ultimaInformada ? formatNumber(ultimaInformada.total) : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-ok-400/20 bg-ink-900 px-4 py-3">
              <p className="text-xs uppercase tracking-wider text-ink-400">Verificadas (válidas)</p>
              <p className="mt-1 font-display text-xl font-bold tabular text-ok-400">
                {ultimaVerificada ? formatNumber(ultimaVerificada.validas) : "—"}
              </p>
            </div>
          </div>
          {p.status !== "aprovada" && (
            <p className="mb-3 text-xs text-ink-400">Visualizações verificadas só podem ser registradas depois de aprovar.</p>
          )}
          {p.status === "aprovada" && (
            <div className="mb-4">
              <BaseBox base={base} acao={<ResolverDivergenciaButton id={p.id} titulo={p.titulo} base={base} />} />
              <ResolucoesHistory resolucoes={resolucoes} />
            </div>
          )}
          <div className="mb-4">
            <PublicationViewsChart leituras={leituras} titulo={p.titulo} demo={user.isDemo} />
          </div>
          <ViewsHistory leituras={leituras} />
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <History aria-hidden className="h-4 w-4 text-gold-400" /> Histórico
            </span>
          }
          description="Registro permanente: cada mudança de situação, quem fez e quando. Não pode ser alterado nem apagado."
        />
        <ol className="relative space-y-4 border-l border-ink-700 pl-5">
          {historico.map((h) => (
            <li key={h.id} className="relative">
              <span aria-hidden className="absolute -left-[1.6rem] top-1 h-2.5 w-2.5 rounded-full border-2 border-ink-850 bg-gold-400" />
              <p className="text-sm text-ink-100">
                {h.de ? (
                  <>
                    {ROTULO_PUBLICACAO[h.de].label} → <strong>{ROTULO_PUBLICACAO[h.para].label}</strong>
                  </>
                ) : (
                  <>
                    Enviada · <strong>{ROTULO_PUBLICACAO[h.para].label}</strong>
                  </>
                )}
              </p>
              <p className="text-xs text-ink-400">
                {formatDataHoraBR(h.em)}
                {h.por && <> · por {h.por}</>}
              </p>
              {h.motivo && <p className="mt-1 text-xs text-danger-400">Motivo: {h.motivo}</p>}
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}
