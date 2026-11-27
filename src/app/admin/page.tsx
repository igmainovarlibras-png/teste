import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Eye,
  Lock,
  Megaphone,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LineChart } from "@/components/charts/line-chart";
import { DashboardSkeleton, RedeBadge } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { Progress } from "@/components/ui/progress";
import { StatCard } from "@/components/ui/stat-card";
import { SemDadosGrafico } from "@/components/views/publication-views-chart";
import { requireAdmin } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { listarCampanhasAdmin } from "@/lib/campaigns/admin";
import { contarUltimosDias, proporcao, somarDias } from "@/lib/dashboard/resumo";
import { agoraISO, formatDataHoraBR, formatDateBR, paraDataLocal } from "@/lib/dates";
import { listarSaquesAdmin, movimentosDoPeriodo, relatorioCampanhas, resumoFinanceiro } from "@/lib/finance/admin";
import { formatBRL, formatNumber, formatPercent } from "@/lib/format";
import { contarPublicacoes, listarPublicacoesAdmin } from "@/lib/submissions/admin";
import { listarAssinantes } from "@/lib/subscriptions/admin";
import { resumoVisualizacoes, serieVisualizacoesAdmin } from "@/lib/views/admin";
import { diasDoPeriodo, organizarSerieAdmin } from "@/lib/views/series";

export const metadata: Metadata = { title: "Dashboard administrativo" };

const STATUS_CAMPANHA: Record<string, { label: string; tone: BadgeTone }> = {
  rascunho: { label: "Rascunho", tone: "neutral" },
  ativa: { label: "Ativa", tone: "ok" },
  pausada: { label: "Pausada", tone: "warn" },
  encerrada: { label: "Encerrada", tone: "neutral" },
};

const DIAS_GRAFICO = 30;

export default function AdminDashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <AdminDashboard />
    </Suspense>
  );
}

/**
 * Dashboard do admin — SOMENTE dados reais do Supabase (no modo demonstração,
 * os exemplos das próprias funções de leitura). Sem dados → zero ou aviso.
 */
async function AdminDashboard() {
  // Checagem definitiva no servidor: editor comum é mandado de volta para /painel.
  const user = await requireAdmin();

  const agora = new Date();
  const hoje = paraDataLocal(agoraISO());
  const inicioGrafico = somarDias(hoje, -(DIAS_GRAFICO - 1));
  const inicioMovimentos = new Date(agora.getTime() - DIAS_GRAFICO * 86_400_000).toISOString();
  const fimMovimentos = new Date(agora.getTime() + 60_000).toISOString();

  const [editores, contagem, fila, financeiro, views, campanhas, orcamentos, saques, movimentos, serie] = await Promise.all([
    listarAssinantes(),
    contarPublicacoes(),
    listarPublicacoesAdmin({}),
    resumoFinanceiro(),
    resumoVisualizacoes(),
    listarCampanhasAdmin(),
    relatorioCampanhas(),
    listarSaquesAdmin(null),
    movimentosDoPeriodo(inicioMovimentos, fimMovimentos),
    serieVisualizacoesAdmin({ inicio: inicioGrafico, fim: hoje }),
  ]);

  const emAnalise = contagem.aguardando + contagem.em_analise;
  const pendentesFila = fila.itens.filter((p) => p.status === "aguardando" || p.status === "em_analise").slice(0, 5);
  const ativas = campanhas.filter((c) => c.status === "ativa").length;
  const novosEditores = contarUltimosDias(
    editores.map((e) => e.cadastradoEm),
    30,
    agora,
  );
  const grafico = organizarSerieAdmin(serie, diasDoPeriodo(inicioGrafico, hoje));
  const temGrafico = serie.length > 0;
  const campanhasOrcamento = orcamentos.filter((c) => c.situacao !== "rascunho");

  return (
    <>
      <PageHeader
        title="Dashboard geral"
        description="Editores, campanhas e dinheiro em movimento — tudo em uma tela. A plataforma é gratuita para os editores."
      />

      {user.isDemo && (
        <DemoBanner className="mb-6">Modo demonstração: os números são exemplos e não existem no banco.</DemoBanner>
      )}

      <section aria-label="Indicadores" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard
          label="Editores cadastrados"
          icon={Users}
          value={formatNumber(editores.length)}
          hint={`${formatNumber(novosEditores)} nos últimos 30 dias`}
        />
        <StatCard label="Publicações em análise" icon={ShieldAlert} value={formatNumber(emAnalise)} hint="Aguardando validação" />
        <StatCard
          label="Ganhos a aprovar"
          icon={Wallet}
          highlight
          value={formatBRL(financeiro.pendentes)}
          hint={`${formatNumber(financeiro.pendentesQtd)} ganho(s) pendente(s)`}
        />
        <StatCard
          label="Views verificadas"
          icon={Eye}
          value={formatNumber(views.viewsVerificadas)}
          hint={`Em ${formatNumber(views.aprovadas)} publicação(ões) aprovada(s)`}
        />
        <StatCard label="Campanhas ativas" icon={ShieldCheck} value={formatNumber(ativas)} hint="Recebendo publicações" />
        <StatCard
          label="Saques solicitados"
          icon={Banknote}
          value={formatBRL(financeiro.saquesAbertos)}
          hint={`${formatNumber(financeiro.saquesAbertosQtd)} pedido(s) aguardando`}
        />
      </section>

      <Card className="mt-6">
        <CardHeader
          title="Views verificadas"
          description={`Toda a plataforma, últimos ${DIAS_GRAFICO} dias (${formatDateBR(inicioGrafico)} a ${formatDateBR(hoje)}). Views informadas não entram.`}
          action={
            <Link href="/admin/visualizacoes/graficos" className="text-sm font-semibold text-gold-400 hover:text-gold-300">
              Ver gráficos
            </Link>
          }
        />
        {user.isDemo ? (
          <SemDadosGrafico>No modo demonstração os gráficos ficam vazios: eles só usam dados reais do banco.</SemDadosGrafico>
        ) : temGrafico ? (
          <LineChart
            titulo="Views verificadas por dia, toda a plataforma"
            modo="linha"
            series={[{ id: "geral", nome: "Views verificadas", cor: "var(--chart-1)", pontos: grafico.geral }]}
          />
        ) : (
          <SemDadosGrafico>
            Ainda não existem dados para este gráfico: nenhuma conferência de views foi registrada nos últimos {DIAS_GRAFICO}{" "}
            dias.
          </SemDadosGrafico>
        )}
      </Card>

      {/* Orçamento das campanhas */}
      <Card className="mt-6">
        <CardHeader
          title="Orçamento das campanhas"
          description="Quanto já foi comprometido com ganhos e quanto ainda resta"
          action={<Badge tone="neutral">{ativas} ativa(s)</Badge>}
        />
        {campanhasOrcamento.length === 0 ? (
          <Vazio icon={Megaphone} texto="Ainda não existem campanhas publicadas." href="/admin/campanhas" acao="Ir para campanhas" />
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-ink-700 text-xs uppercase tracking-wider text-ink-400">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Campanha</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Participantes</th>
                  <th scope="col" className="w-[28%] px-3 py-3 font-medium">Orçamento usado</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Restante</th>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {campanhasOrcamento.map((c) => {
                  const s = STATUS_CAMPANHA[c.situacao] ?? { label: c.situacao, tone: "neutral" as BadgeTone };
                  const uso = proporcao(c.comprometido, c.orcamento);
                  const detalhe = campanhas.find((x) => x.id === c.id);
                  return (
                    <tr key={c.id} className="hover:bg-ink-800/50">
                      <td className="px-5 py-3 sm:px-6">
                        <Link href={`/admin/campanhas/${c.id}`} className="font-medium text-ink-100 hover:text-gold-300">
                          {c.nome}
                        </Link>
                        {detalhe && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {detalhe.redes.map((rede) => (
                              <RedeBadge key={rede} rede={rede} />
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right tabular text-ink-300">
                        {detalhe ? formatNumber(detalhe.participantes) : "—"}
                        <span className="block text-xs text-ink-400">{formatNumber(c.editores)} com ganhos</span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="mb-1.5 flex justify-between text-xs text-ink-400 tabular">
                          <span>{formatBRL(c.comprometido)}</span>
                          <span>{formatPercent(uso)}</span>
                        </div>
                        <Progress
                          value={uso}
                          tone={uso >= 1 ? "danger" : uso >= 0.75 ? "warn" : "gold"}
                          label={`Orçamento usado de ${c.nome}`}
                        />
                      </td>
                      <td className="px-3 py-3 text-right font-semibold tabular">
                        {formatBRL(c.disponivel)}
                        <span className="block text-xs font-normal text-ink-400">de {formatBRL(c.orcamento)}</span>
                      </td>
                      <td className="px-5 py-3 sm:px-6">
                        <Badge tone={s.tone} dot>
                          {s.label}
                        </Badge>
                        {detalhe && c.situacao === "ativa" && (
                          <span className="mt-1 block text-xs text-ink-400">até {formatDateBR(detalhe.fim)}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {/* Fila de validação */}
        <Card>
          <CardHeader
            title="Fila de validação"
            description="Publicações aguardando conferência"
            action={<Badge tone="info">{emAnalise} em análise</Badge>}
          />
          {pendentesFila.length === 0 ? (
            <p className="rounded-lg border border-dashed border-ink-700 bg-ink-900 px-3 py-6 text-center text-sm text-ink-400">
              Nenhuma publicação aguardando validação.
            </p>
          ) : (
            <ul className="divide-y divide-ink-700/60">
              {pendentesFila.map((v) => (
                <li key={v.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <Link href={`/admin/validacao/${v.id}`} className="block truncate font-medium hover:text-gold-300">
                      {v.titulo}
                    </Link>
                    <p className="truncate text-xs text-ink-400">
                      {v.editor} · {v.campanha} · {formatDataHoraBR(v.enviadaEm)}
                    </p>
                  </div>
                  <RedeBadge rede={v.rede} />
                </li>
              ))}
            </ul>
          )}
          {emAnalise > pendentesFila.length && (
            <Link href="/admin/validacao" className="mt-4 block text-sm font-semibold text-gold-400 hover:text-gold-300">
              Ver todas na fila
            </Link>
          )}
        </Card>

        {/* Saques */}
        <Card>
          <CardHeader
            title="Saques pendentes"
            description="Pedidos de saque aguardando pagamento"
            action={<Badge tone="warn">{financeiro.saquesAbertosQtd} pedido(s)</Badge>}
          />
          {saques.itens.length === 0 ? (
            <p className="rounded-lg border border-dashed border-ink-700 bg-ink-900 px-3 py-6 text-center text-sm text-ink-400">
              Nenhum saque aguardando pagamento.
            </p>
          ) : (
            <ul className="divide-y divide-ink-700/60">
              {saques.itens.slice(0, 5).map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <Link href="/admin/saques" className="block truncate font-medium hover:text-gold-300">
                      {s.editor}
                    </Link>
                    <p className="truncate text-xs text-ink-400">
                      Pix ({s.tipoChave}) · pedido em {formatDataHoraBR(s.pedidoEm)}
                    </p>
                  </div>
                  <p className="shrink-0 font-semibold tabular">{formatBRL(s.valor)}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 flex items-start gap-2 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-xs text-ink-400">
            <ShieldAlert aria-hidden className="mt-px h-3.5 w-3.5 shrink-0 text-gold-400" />
            Cada saque só pode ser pago uma vez: o banco recusa pagamentos duplicados e saldo negativo.
          </p>
        </Card>
      </div>

      {/* Movimentações */}
      <Card className="mt-6">
        <CardHeader
          title="Últimas movimentações"
          description={`Ganhos aprovados e saques pagos nos últimos ${DIAS_GRAFICO} dias`}
          action={
            <span className="flex items-center gap-1.5 text-xs text-ink-400">
              <Lock aria-hidden className="h-3.5 w-3.5" /> Somente leitura
            </span>
          }
        />
        {movimentos.length === 0 ? (
          <p className="rounded-lg border border-dashed border-ink-700 bg-ink-900 px-3 py-6 text-center text-sm text-ink-400">
            Ainda não existem movimentações nos últimos {DIAS_GRAFICO} dias.
          </p>
        ) : (
          <ul className="divide-y divide-ink-700/60">
            {movimentos.slice(0, 8).map((m) => {
              const credito = m.tipo === "ganho_aprovado";
              const Icon = credito ? ArrowDownLeft : ArrowUpRight;
              return (
                <li key={`${m.tipo}-${m.id}`} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <span
                    className={cn(
                      "grid h-9 w-9 shrink-0 place-items-center rounded-lg border",
                      credito ? "border-ok-400/30 bg-ok-900 text-ok-400" : "border-ink-600 bg-ink-800 text-ink-300",
                    )}
                  >
                    <Icon aria-hidden className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {credito ? "Ganho aprovado" : "Saque pago"} · {m.editor}
                    </p>
                    <p className="truncate text-xs text-ink-400">
                      {m.descricao} · {formatDataHoraBR(m.em)}
                    </p>
                  </div>
                  <p className={cn("shrink-0 font-semibold tabular", credito ? "text-ok-400" : "text-ink-200")}>
                    {credito ? "+" : "−"}
                    {formatBRL(m.valor)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}

function Vazio({ icon: Icon, texto, href, acao }: { icon: typeof Megaphone; texto: string; href: string; acao: string }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-ink-700 bg-ink-900 px-4 py-8 text-center">
      <Icon aria-hidden className="h-7 w-7 text-ink-500" />
      <p className="mt-3 text-sm text-ink-400">{texto}</p>
      <Link href={href} className="mt-3 text-sm font-semibold text-gold-400 hover:text-gold-300">
        {acao}
      </Link>
    </div>
  );
}
