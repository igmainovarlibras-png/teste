import { BadgeCheck, Clock, ExternalLink, Eye, Info, Send } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { LineChart } from "@/components/charts/line-chart";
import { DashboardSkeleton, RedeBadge } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { SubmissionStatus } from "@/components/submissions/submission-status";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { BaseBadge } from "@/components/views/base-pagavel";
import { PublicationViewsChart, SemDadosGrafico } from "@/components/views/publication-views-chart";
import { InformarViewsButton } from "@/components/views/views-buttons";
import { ViewsHistory } from "@/components/views/views-history";
import { requireUser } from "@/lib/auth/session";
import { formatDataHoraBR } from "@/lib/dates";
import { formatNumber } from "@/lib/format";
import { ROTULO_ORIGEM_BASE } from "@/lib/views/base";
import { minhasVisualizacoes, type VisualizacaoEditor } from "@/lib/views/data";
import { ehVerificada } from "@/lib/views/regras";
import { seriesDaPublicacao, somarSeries, temDadosParaGrafico } from "@/lib/views/series";

export const metadata: Metadata = { title: "Acompanhar views" };

export default function ViewsPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Views />
    </Suspense>
  );
}

async function Views() {
  const user = await requireUser();
  const itens = await minhasVisualizacoes();
  const aprovadas = itens.filter((i) => i.status === "aprovada");
  const somaVerificadas = aprovadas.reduce((s, i) => s + (i.verificadas ?? 0), 0);
  const semVerificacao = aprovadas.filter((i) => i.verificadas === null).length;
  // Base para pagamento: uma leitura por publicação (manual ou API), divergências fora.
  const somaBase = aprovadas.reduce((s, i) => s + (i.base.situacao === "divergente" ? 0 : (i.base.baseViews ?? 0)), 0);
  // Gráfico geral: só leituras VERIFICADAS reais das publicações aprovadas.
  const somaGeral = somarSeries(
    aprovadas.map(
      (i) =>
        seriesDaPublicacao(
          i.historico.map((l) => ({ em: l.em, total: l.total, validas: l.validas, verificada: ehVerificada(l.origem) })),
        ).verificadas,
    ),
  );

  return (
    <>
      <PageHeader
        title="Acompanhar views"
        description="As visualizações de cada publicação que você enviou: as que você informou e as que a equipe já conferiu."
      />
      {user.isDemo && <DemoBanner className="mb-6">Números fictícios do modo demonstração.</DemoBanner>}

      <Card className="mb-6">
        <ul className="grid gap-4 text-sm md:grid-cols-3">
          <li className="flex gap-3">
            <Eye aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-ink-400" />
            <span className="text-ink-300">
              <strong className="text-ink-100">Informadas:</strong> o número que você vê no post. Ajuda a equipe, mas não gera
              ganho.
            </span>
          </li>
          <li className="flex gap-3">
            <BadgeCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-ok-400" />
            <span className="text-ink-300">
              <strong className="text-ink-100">Verificadas:</strong> conferidas pela equipe ou lidas pelas APIs oficiais das
              redes (quando conectadas). Só elas valem, e nunca somamos as duas fontes.
            </span>
          </li>
          <li className="flex gap-3">
            <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
            <span className="text-ink-300">
              <strong className="text-ink-100">Ganhos:</strong> o cálculo a partir das views verificadas chega na próxima
              etapa. Nada é pago automaticamente.
            </span>
          </li>
        </ul>
      </Card>

      {itens.length === 0 ? (
        <Card className="flex flex-col items-center py-14 text-center">
          <Send aria-hidden className="h-8 w-8 text-ink-500" />
          <p className="mt-3 font-semibold">Nenhuma publicação para acompanhar</p>
          <p className="mt-1 max-w-sm text-sm text-ink-400">Envie o link de um corte publicado e acompanhe as views aqui.</p>
          <ButtonLink href="/painel/enviar" className="mt-5">
            Enviar publicação
          </ButtonLink>
        </Card>
      ) : (
        <>
          <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Resumo label="Publicações acompanhadas" valor={formatNumber(itens.length)} />
            <Resumo label="Views verificadas (aprovadas)" valor={formatNumber(somaVerificadas)} />
            <Resumo label="Base p/ pagamento (views)" valor={formatNumber(somaBase)} destaque />
            <Resumo label="Aprovadas sem verificação" valor={formatNumber(semVerificacao)} />
          </dl>

          <Card className="mb-6">
            <CardHeader
              title="Evolução das suas views verificadas"
              description="Soma da última conferência de cada publicação aprovada, a cada nova conferência. Views informadas não entram."
            />
            {user.isDemo ? (
              <SemDadosGrafico>No modo demonstração os gráficos ficam vazios: eles só usam dados reais do banco.</SemDadosGrafico>
            ) : temDadosParaGrafico([somaGeral]) ? (
              <LineChart
                titulo="Evolução das suas views verificadas"
                comHora
                series={[{ id: "soma", nome: "Views verificadas", cor: "var(--chart-1)", pontos: somaGeral }]}
              />
            ) : (
              <SemDadosGrafico>
                Ainda não existem dados suficientes para este gráfico: ele aparece quando houver pelo menos 2 conferências da
                equipe nas suas publicações aprovadas.
              </SemDadosGrafico>
            )}
          </Card>

          <ul className="space-y-3">
            {itens.map((i) => (
              <Item key={i.id} i={i} demo={user.isDemo} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function Resumo({ label, valor, destaque = false }: { label: string; valor: string; destaque?: boolean }) {
  return (
    <div className="surface px-4 py-3">
      <dt className="text-xs uppercase tracking-wider text-ink-400">{label}</dt>
      <dd className={destaque ? "mt-1 font-display text-2xl font-bold tabular text-gold-gradient" : "mt-1 font-display text-2xl font-bold tabular"}>
        {valor}
      </dd>
    </div>
  );
}

function Item({ i, demo }: { i: VisualizacaoEditor; demo: boolean }) {
  return (
    <li className="surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-ink-100">{i.titulo}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-ink-400">
            {i.campanha} <RedeBadge rede={i.rede} />
            <a
              href={i.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-gold-400 hover:text-gold-300"
            >
              Abrir <ExternalLink aria-hidden className="h-3 w-3" />
            </a>
          </p>
        </div>
        <SubmissionStatus status={i.status} />
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-ink-700 bg-ink-900 px-4 py-3">
          <p className="text-xs uppercase tracking-wider text-ink-400">Informadas por você</p>
          <p className="mt-1 font-display text-xl font-bold tabular">{i.informadas === null ? "—" : formatNumber(i.informadas)}</p>
          {i.informadasEm && <p className="text-xs text-ink-400">em {formatDataHoraBR(i.informadasEm)}</p>}
        </div>
        <div className="rounded-xl border border-ok-400/20 bg-ink-900 px-4 py-3">
          <p className="text-xs uppercase tracking-wider text-ink-400">Verificadas</p>
          <p className="mt-1 font-display text-xl font-bold tabular text-ok-400">
            {i.verificadas === null ? "—" : formatNumber(i.verificadas)}
          </p>
          <p className="text-xs text-ink-400">
            {i.verificadasEm
              ? `conferidas em ${formatDataHoraBR(i.verificadasEm)}`
              : i.status === "aprovada"
                ? "aguardando a conferência da equipe"
                : "só depois que a publicação for aprovada"}
          </p>
        </div>
        <div className="rounded-xl border border-gold-600/30 bg-ink-900 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-wider text-ink-400">Base p/ pagamento</p>
            {i.status === "aprovada" && <BaseBadge base={i.base} />}
          </div>
          <p className="mt-1 font-display text-xl font-bold tabular">
            {i.base.situacao === "divergente" || i.base.baseViews === null ? "—" : formatNumber(i.base.baseViews)}
          </p>
          <p className="text-xs text-ink-400">
            {i.status !== "aprovada"
              ? "só depois que a publicação for aprovada"
              : i.base.situacao === "divergente"
                ? "a equipe está conferindo; fica fora até a decisão"
                : i.base.baseOrigem
                  ? `vale a ${ROTULO_ORIGEM_BASE[i.base.baseOrigem]}`
                  : "aguardando a conferência"}
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        {i.proximoInformeEm ? (
          <p className="flex items-center gap-1.5 text-xs text-ink-400">
            <Clock aria-hidden className="h-3.5 w-3.5" /> Você poderá informar de novo em {formatDataHoraBR(i.proximoInformeEm)}.
          </p>
        ) : (
          <InformarViewsButton id={i.id} titulo={i.titulo} />
        )}
      </div>

      <div className="mt-4">
        <PublicationViewsChart leituras={i.historico} titulo={i.titulo} demo={demo} />
      </div>

      <details className="group mt-4">
        <summary className="cursor-pointer text-sm font-semibold text-ink-300 hover:text-ink-100">
          Histórico por data ({i.historico.length})
        </summary>
        <div className="mt-3">
          <ViewsHistory leituras={i.historico} />
        </div>
      </details>
    </li>
  );
}
