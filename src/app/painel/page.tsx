import { CircleCheck, Clock, Coins, Eye, FileCheck2, Hourglass, Megaphone, Send, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LineChart } from "@/components/charts/line-chart";
import { DashboardSkeleton, RedeBadge } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { SubmissionStatus } from "@/components/submissions/submission-status";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { Progress } from "@/components/ui/progress";
import { StatCard } from "@/components/ui/stat-card";
import { SemDadosGrafico } from "@/components/views/publication-views-chart";
import { requireUser } from "@/lib/auth/session";
import { listarCampanhas, minhasParticipacoes } from "@/lib/campaigns/data";
import { diasRestantes, ganhosPorPublicacao, proporcao, resumirPublicacoes } from "@/lib/dashboard/resumo";
import { formatDateBR } from "@/lib/dates";
import { REDE_LABEL } from "@/lib/demo/shared";
import { meusGanhos, minhaCarteira } from "@/lib/finance/data";
import { formatBRL, formatNumber, formatRate } from "@/lib/format";
import { minhasPublicacoes } from "@/lib/submissions/data";
import { minhasVisualizacoes } from "@/lib/views/data";
import { ehVerificada } from "@/lib/views/regras";
import { seriesDaPublicacao, somarSeries, temDadosParaGrafico } from "@/lib/views/series";

export const metadata: Metadata = { title: "Dashboard" };

export default function EditorDashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <EditorDashboard />
    </Suspense>
  );
}

/**
 * Dashboard do editor — SOMENTE dados reais do Supabase (no modo demonstração,
 * os dados de exemplo das próprias funções de leitura). Sem dados → zero ou aviso.
 */
async function EditorDashboard() {
  const user = await requireUser();
  const [carteira, publicacoes, ganhos, visualizacoes, campanhas, participacoes] = await Promise.all([
    minhaCarteira(),
    minhasPublicacoes(),
    meusGanhos(),
    minhasVisualizacoes(),
    listarCampanhas(),
    minhasParticipacoes(),
  ]);
  const primeiroNome = user.name.split(" ")[0];
  const agora = new Date();

  const resumo = resumirPublicacoes(publicacoes);
  const ganhoPorPub = ganhosPorPublicacao(ganhos);

  // Gráfico: só leituras VERIFICADAS reais das publicações aprovadas.
  const serieGeral = somarSeries(
    visualizacoes
      .filter((i) => i.status === "aprovada")
      .map(
        (i) =>
          seriesDaPublicacao(
            i.historico.map((l) => ({ em: l.em, total: l.total, validas: l.validas, verificada: ehVerificada(l.origem) })),
          ).verificadas,
      ),
  );

  // Campanhas em que o editor participa (ativo), com os números dele em cada uma.
  const minhasCampanhas = campanhas
    .filter((c) => participacoes.get(c.id)?.situacao === "ativa")
    .map((c) => {
      const pubs = publicacoes.filter((p) => p.campanhaId === c.id);
      return {
        ...c,
        minhasViews: resumirPublicacoes(pubs).viewsVerificadas,
        meuGanho: pubs.reduce((s, p) => s + (ganhoPorPub.get(p.id) ?? 0), 0),
        publicacoes: pubs.length,
      };
    });

  const recentes = publicacoes.slice(0, 5);

  return (
    <>
      <PageHeader
        title={
          <>
            E aí, <span className="text-gold-gradient">{primeiroNome}</span>.
          </>
        }
        description="Resumo das suas campanhas, publicações, views e ganhos."
      />

      {user.isDemo && (
        <DemoBanner className="mb-6">Modo demonstração: os números são exemplos e não existem no banco.</DemoBanner>
      )}

      {/* Indicadores */}
      <section aria-label="Indicadores" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard
          label="Views verificadas"
          icon={Eye}
          value={formatNumber(resumo.viewsVerificadas)}
          hint={
            resumo.aprovadasSemVerificacao > 0
              ? `${resumo.aprovadasSemVerificacao} aprovada(s) aguardando conferência`
              : "Conferidas pela equipe, em publicações aprovadas"
          }
        />
        <StatCard
          label="Publicações em análise"
          icon={Hourglass}
          value={formatNumber(resumo.emAnalise)}
          hint="Aguardando validação da equipe"
        />
        <StatCard
          label="Publicações aprovadas"
          icon={FileCheck2}
          value={formatNumber(resumo.aprovadas)}
          hint={`de ${formatNumber(resumo.enviadas)} enviada(s)`}
        />
        <StatCard label="Ganhos pendentes" icon={Clock} value={formatBRL(carteira.pendente)} hint="Calculados, aguardando aprovação" />
        <StatCard
          label="Saldo disponível"
          icon={Wallet}
          highlight
          value={formatBRL(carteira.disponivel)}
          hint="Ganhos aprovados, prontos para saque"
        />
        <StatCard label="Já sacado" icon={CircleCheck} value={formatBRL(carteira.sacado)} hint="Total já pago via Pix" />
      </section>

      {/* Gráfico */}
      <Card className="mt-6">
        <CardHeader
          title="Evolução das suas views verificadas"
          description="Soma da última conferência de cada publicação aprovada. Views informadas por você não entram."
        />
        {user.isDemo ? (
          <SemDadosGrafico>No modo demonstração os gráficos ficam vazios: eles só usam dados reais do banco.</SemDadosGrafico>
        ) : temDadosParaGrafico([serieGeral]) ? (
          <LineChart
            titulo="Evolução das suas views verificadas"
            comHora
            series={[{ id: "soma", nome: "Views verificadas", cor: "var(--chart-1)", pontos: serieGeral }]}
          />
        ) : (
          <SemDadosGrafico>
            Ainda não existem dados para este gráfico. Ele aparece quando houver pelo menos 2 conferências da equipe nas suas
            publicações aprovadas.
          </SemDadosGrafico>
        )}
      </Card>

      {/* Campanhas */}
      <section aria-labelledby="campanhas-titulo" className="mt-8">
        <h2 id="campanhas-titulo" className="mb-4 font-display text-lg font-semibold">
          Suas campanhas
        </h2>
        {minhasCampanhas.length === 0 ? (
          <Vazio
            icon={Megaphone}
            titulo="Você ainda não participa de nenhuma campanha"
            texto="Escolha uma campanha, entre nela e comece a enviar seus cortes."
            href="/painel/campanhas"
            acao="Ver campanhas"
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {minhasCampanhas.map((c) => {
              const restante = Math.max(0, c.orcamentoTotalCentavos - c.orcamentoComprometidoCentavos);
              const usoRestante = proporcao(restante, c.orcamentoTotalCentavos);
              const dias = diasRestantes(c.fim, agora);
              return (
                <Card key={c.id} className="flex flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display font-semibold leading-snug">
                      <Link href={`/painel/campanhas/${c.id}`} className="hover:text-gold-300">
                        {c.nome}
                      </Link>
                    </h3>
                    {c.status === "ativa" && Date.parse(c.fim) <= agora.getTime() ? (
                      <Badge tone="neutral">Prazo encerrado</Badge>
                    ) : c.status === "ativa" ? (
                      <Badge tone={dias <= 10 ? "warn" : "neutral"}>{dias === 1 ? "1 dia" : `${dias} dias`}</Badge>
                    ) : (
                      <Badge tone="neutral">{c.status === "pausada" ? "Pausada" : "Encerrada"}</Badge>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {c.redes.map((r) => (
                      <RedeBadge key={r} rede={r} />
                    ))}
                  </div>
                  <p className="mt-3 text-sm text-gold-300">{formatRate(c.valorCentavos, c.viewsPorLote)}</p>
                  <p className="text-xs text-ink-400">
                    Meta mínima: {formatNumber(c.metaMinimaViews)} views · até {formatDateBR(c.fim)}
                  </p>

                  <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-ink-700 pt-4">
                    <div>
                      <dt className="text-xs text-ink-400">Publicações</dt>
                      <dd className="mt-0.5 font-semibold tabular">{formatNumber(c.publicacoes)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-400">Views verificadas</dt>
                      <dd className="mt-0.5 font-semibold tabular">{formatNumber(c.minhasViews)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-400">Seu ganho</dt>
                      <dd className="mt-0.5 font-semibold tabular text-gold-300">{formatBRL(c.meuGanho)}</dd>
                    </div>
                  </dl>

                  <div className="mt-4 space-y-3">
                    {c.limiteIndividualCentavos !== null && (
                      <div>
                        <div className="mb-1.5 flex justify-between text-xs text-ink-400">
                          <span>Seu limite individual</span>
                          <span className="tabular">
                            {formatBRL(c.meuGanho)} / {formatBRL(c.limiteIndividualCentavos)}
                          </span>
                        </div>
                        <Progress
                          value={proporcao(c.meuGanho, c.limiteIndividualCentavos)}
                          label={`Limite individual usado em ${c.nome}`}
                        />
                      </div>
                    )}
                    <div>
                      <div className="mb-1.5 flex justify-between text-xs text-ink-400">
                        <span>Orçamento restante da campanha</span>
                        <span className="tabular">{formatBRL(restante)}</span>
                      </div>
                      <Progress
                        value={usoRestante}
                        tone={usoRestante < 0.25 ? "warn" : "ok"}
                        label={`Orçamento restante de ${c.nome}`}
                      />
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Publicações recentes */}
      <Card className="mt-8">
        <CardHeader
          title="Publicações recentes"
          description="Situação de validação, views verificadas e ganho de cada post"
          action={
            publicacoes.length > 0 ? (
              <Link href="/painel/views"className="text-sm font-semibold text-gold-400 hover:text-gold-300">
                Ver todas
              </Link>
            ) : undefined
          }
        />
        {recentes.length === 0 ? (
          <Vazio
            icon={Send}
            titulo="Você ainda não enviou publicações"
            texto="Quando você enviar o link de um corte publicado, ele aparece aqui com a situação da validação."
            href="/painel/enviar"
            acao="Enviar publicação"
          />
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-ink-700 text-xs uppercase tracking-wider text-ink-400">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Publicação</th>
                  <th scope="col" className="px-3 py-3 font-medium">Campanha</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Views verificadas</th>
                  <th scope="col" className="px-3 py-3 font-medium">Situação</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium sm:px-6">Ganho</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {recentes.map((p) => {
                  const ganho = ganhoPorPub.get(p.id);
                  return (
                    <tr key={p.id} className="hover:bg-ink-800/50">
                      <td className="px-5 py-3 sm:px-6">
                        <p className="font-medium text-ink-100">{p.titulo}</p>
                        <p className="mt-0.5 text-xs text-ink-400">
                          {formatDateBR(p.enviadaEm)} · {REDE_LABEL[p.rede]}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-ink-300">{p.campanha}</td>
                      <td className="px-3 py-3 text-right tabular">
                        {p.viewsVerificadas === null ? <span className="text-ink-500">—</span> : formatNumber(p.viewsVerificadas)}
                      </td>
                      <td className="px-3 py-3">
                        <SubmissionStatus status={p.status} />
                        {p.motivo && <p className="mt-1 text-xs text-ink-400">{p.motivo}</p>}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold tabular sm:px-6">
                        {ganho === undefined ? <span className="font-normal text-ink-500">—</span> : formatBRL(ganho)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="mt-8 flex items-center gap-2 text-xs text-ink-500">
        <Coins aria-hidden className="h-3.5 w-3.5" />
        A plataforma é gratuita. “—” significa que ainda não há dado. Valores oficiais são sempre calculados no servidor.
      </p>
    </>
  );
}

function Vazio({
  icon: Icon,
  titulo,
  texto,
  href,
  acao,
}: {
  icon: typeof Send;
  titulo: string;
  texto: string;
  href: string;
  acao: string;
}) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-ink-700 bg-ink-900 px-4 py-10 text-center">
      <Icon aria-hidden className="h-7 w-7 text-ink-500" />
      <p className="mt-3 font-semibold">{titulo}</p>
      <p className="mt-1 max-w-sm text-sm text-ink-400">{texto}</p>
      <ButtonLink href={href} className="mt-5">
        {acao}
      </ButtonLink>
    </div>
  );
}
