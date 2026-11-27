import { Download, PiggyBank, Receipt } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import { Suspense } from "react";
import { FilterChip, FilterDate } from "@/components/admin/filters";
import { DashboardSkeleton } from "@/components/dashboard/shared";
import { FinanceTabs } from "@/components/finance/finance-tabs";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { Progress } from "@/components/ui/progress";
import { requireAdmin } from "@/lib/auth/session";
import { agoraISO, formatDataHoraBR, formatDateBR, paraDataLocal } from "@/lib/dates";
import { movimentosDoPeriodo, relatorioCampanhas } from "@/lib/finance/admin";
import { PRESETS_PERIODO, resolverPeriodo } from "@/lib/finance/periodo";
import { formatBRL, formatNumber } from "@/lib/format";

export const metadata: Metadata = { title: "Relatórios financeiros" };

type SP = Awaited<PageProps<"/admin/relatorios">["searchParams"]>;
const texto = (v: SP[string]) => (typeof v === "string" ? v : undefined);

const SITUACAO: Record<string, { label: string; tone: "ok" | "warn" | "neutral" }> = {
  ativa: { label: "Ativa", tone: "ok" },
  pausada: { label: "Pausada", tone: "warn" },
  encerrada: { label: "Encerrada", tone: "neutral" },
};

export default function RelatoriosPage({ searchParams }: PageProps<"/admin/relatorios">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Relatorios searchParams={searchParams} />
    </Suspense>
  );
}

async function Relatorios({ searchParams }: { searchParams: PageProps<"/admin/relatorios">["searchParams"] }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const p = resolverPeriodo({ de: texto(sp.de), ate: texto(sp.ate), dias: texto(sp.dias) }, paraDataLocal(agoraISO()));
  const [campanhas, movimentos] = await Promise.all([relatorioCampanhas(), movimentosDoPeriodo(p.inicioISO, p.fimISO)]);

  const ganhos = movimentos.filter((m) => m.tipo === "ganho_aprovado");
  const saques = movimentos.filter((m) => m.tipo === "saque_pago");
  const soma = (l: typeof movimentos) => l.reduce((s, m) => s + m.valor, 0);
  const qs = `de=${p.inicio}&ate=${p.fim}`;

  return (
    <>
      <PageHeader
        title="Relatórios financeiros"
        description="Orçamento de cada campanha e o que foi aprovado e pago no período. Tudo vem do banco; nada é estimado."
      />
      <FinanceTabs ativa="relatorios" />
      {user.isDemo && <DemoBanner className="mb-4">Números fictícios. No modo demonstração a lista do período fica vazia.</DemoBanner>}

      {/* Orçamentos */}
      <Card className="mb-6 p-0 sm:p-0">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <PiggyBank aria-hidden className="h-4 w-4 text-gold-400" /> Orçamento por campanha
              </span>
            }
            description="Comprometido = pendente + aprovado. O banco nunca deixa passar do orçamento."
          />
          <ButtonLink href="/admin/relatorios/exportar?tipo=campanhas" variant="secondary" size="sm">
            <Download aria-hidden className="h-4 w-4" /> CSV
          </ButtonLink>
        </div>
        {campanhas.length === 0 ? (
          <p className="px-5 pb-6 text-sm text-ink-400 sm:px-6">Nenhuma campanha publicada ainda.</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-y border-ink-700 text-xs uppercase tracking-wider text-ink-400">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Campanha</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Orçamento</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Pendente</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Aprovado</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Disponível</th>
                  <th scope="col" className="w-32 px-3 py-3 font-medium">Uso</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium sm:px-6">Editores · posts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {campanhas.map((c) => {
                  const s = SITUACAO[c.situacao] ?? { label: c.situacao, tone: "neutral" as const };
                  const uso = c.orcamento > 0 ? c.comprometido / c.orcamento : 0;
                  return (
                    <tr key={c.id} className="align-top">
                      <td className="px-5 py-3 sm:px-6">
                        <p className="font-medium text-ink-100">{c.nome}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <Badge tone={s.tone}>{s.label}</Badge>
                          {c.encerradaEm && <span className="text-xs text-ink-400">em {formatDateBR(c.encerradaEm)}</span>}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular">{formatBRL(c.orcamento)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular text-warn-400">{formatBRL(c.pendente)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular text-ok-400">{formatBRL(c.aprovado)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular">{formatBRL(c.disponivel)}</td>
                      <td className="px-3 py-3">
                        <Progress value={uso} label={`Uso do orçamento de ${c.nome}`} tone={uso >= 0.9 ? "warn" : "gold"} />
                        <p className="mt-1 text-xs text-ink-400">{Math.round(uso * 100)}% comprometido</p>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right tabular text-ink-300 sm:px-6">
                        {formatNumber(c.editores)} · {formatNumber(c.publicacoes)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Período */}
      <nav aria-label="Período rápido" className="mb-3 flex flex-wrap gap-2">
        {PRESETS_PERIODO.map((d) => (
          <FilterChip key={d} href={`/admin/relatorios?dias=${d}`} ativo={p.preset === d || (!p.preset && !sp.de && !sp.ate && d === 30)}>
            Últimos {d} dias
          </FilterChip>
        ))}
      </nav>
      <Form action="/admin/relatorios" className="surface mb-4 grid gap-3 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <FilterDate label="De" name="de" valor={p.inicio} />
        <FilterDate label="Até" name="ate" valor={p.fim} />
        <Button type="submit" variant="secondary" className="h-11">
          Aplicar
        </Button>
      </Form>
      {p.aviso && <p className="mb-4 text-xs text-warn-400">{p.aviso}</p>}

      <dl className="mb-6 grid grid-cols-2 gap-3">
        <div className="surface px-4 py-3">
          <dt className="text-xs uppercase tracking-wider text-ink-400">Ganhos aprovados ({ganhos.length})</dt>
          <dd className="mt-1 font-display text-2xl font-bold tabular text-ok-400">{formatBRL(soma(ganhos))}</dd>
        </div>
        <div className="surface px-4 py-3">
          <dt className="text-xs uppercase tracking-wider text-ink-400">Saques pagos ({saques.length})</dt>
          <dd className="mt-1 font-display text-2xl font-bold tabular text-gold-gradient">{formatBRL(soma(saques))}</dd>
        </div>
      </dl>

      <Card className="p-0 sm:p-0">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <Receipt aria-hidden className="h-4 w-4 text-gold-400" /> Movimentos de {formatDateBR(p.inicio)} a {formatDateBR(p.fim)}
              </span>
            }
            description="Ganhos aprovados (entram no saldo dos editores) e saques pagos (Pix feito pela equipe)."
          />
          <ButtonLink href={`/admin/relatorios/exportar?tipo=movimentos&${qs}`} variant="secondary" size="sm">
            <Download aria-hidden className="h-4 w-4" /> CSV
          </ButtonLink>
        </div>
        {movimentos.length === 0 ? (
          <p className="px-5 pb-6 text-sm text-ink-400 sm:px-6">Nenhum ganho aprovado nem saque pago neste período.</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-y border-ink-700 text-xs uppercase tracking-wider text-ink-400">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Data</th>
                  <th scope="col" className="px-3 py-3 font-medium">Tipo</th>
                  <th scope="col" className="px-3 py-3 font-medium">Editor</th>
                  <th scope="col" className="px-3 py-3 font-medium">Detalhe</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium sm:px-6">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {movimentos.map((m) => (
                  <tr key={`${m.tipo}-${m.id}`} className="align-top">
                    <td className="whitespace-nowrap px-5 py-3 text-ink-300 sm:px-6">{formatDataHoraBR(m.em)}</td>
                    <td className="px-3 py-3">
                      <Badge tone={m.tipo === "saque_pago" ? "gold" : "ok"}>{m.tipo === "saque_pago" ? "Saque pago" : "Ganho aprovado"}</Badge>
                    </td>
                    <td className="px-3 py-3 text-ink-100">{m.editor}</td>
                    <td className="px-3 py-3 text-ink-300">
                      {m.descricao}
                      {m.referencia && <p className="break-all font-mono text-xs text-ink-400">Pix: {m.referencia}</p>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-semibold tabular sm:px-6">{formatBRL(m.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
