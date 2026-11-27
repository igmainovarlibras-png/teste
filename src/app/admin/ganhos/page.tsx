import { Calculator, CircleCheck, Inbox, Scale, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { ConfirmAction } from "@/components/admin/confirm-action";
import { FilterChip, FilterSelect } from "@/components/admin/filters";
import { DashboardSkeleton } from "@/components/dashboard/shared";
import { AdjustBalanceForm } from "@/components/finance/adjust-balance-form";
import { FinanceTabs } from "@/components/finance/finance-tabs";
import { PendingEarnings } from "@/components/finance/pending-earnings";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { requireAdmin } from "@/lib/auth/session";
import { listarCampanhasAdmin } from "@/lib/campaigns/admin";
import { formatDataHoraBR } from "@/lib/dates";
import {
  POR_PAGINA_FINANCEIRO,
  editoresComSaldo,
  listarGanhosAdmin,
  previaGanhos,
  resumoFinanceiro,
  type LinhaPrevia,
} from "@/lib/finance/admin";
import { gerarGanhos } from "@/lib/finance/admin-actions";
import { ROTULO_GANHO, ROTULO_LIMITE, ROTULO_MOTIVO, type SituacaoGanho } from "@/lib/finance/regras";
import { formatBRL, formatNumber } from "@/lib/format";

export const metadata: Metadata = { title: "Ganhos" };

const SITUACOES: { id: SituacaoGanho; label: string }[] = [
  { id: "pendente", label: "Pendentes" },
  { id: "aprovado", label: "Aprovados" },
  { id: "cancelado", label: "Cancelados" },
];

type SP = Awaited<PageProps<"/admin/ganhos">["searchParams"]>;
const texto = (v: SP[string]) => (typeof v === "string" ? v : undefined);

export default function GanhosAdminPage({ searchParams }: PageProps<"/admin/ganhos">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <GanhosAdmin searchParams={searchParams} />
    </Suspense>
  );
}

async function GanhosAdmin({ searchParams }: { searchParams: PageProps<"/admin/ganhos">["searchParams"] }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const situacao = SITUACOES.find((s) => s.id === texto(sp.situacao))?.id ?? "pendente";
  const campanha = texto(sp.campanha) || undefined;
  const pagina = Math.max(1, Number.parseInt(texto(sp.pagina) ?? "1", 10) || 1);

  const [resumo, campanhas, previa, { itens, total }, editores] = await Promise.all([
    resumoFinanceiro(),
    listarCampanhasAdmin(),
    previaGanhos(campanha),
    listarGanhosAdmin({ situacao, campanha }, pagina),
    editoresComSaldo(),
  ]);
  const prontos = previa.filter((p) => p.motivo === "pronto");
  const alertas = previa.filter((p) => p.motivo === "views_cairam");
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA_FINANCEIRO));
  const nomeCampanha = campanhas.find((c) => c.id === campanha)?.nome;
  const chaveAjuste = crypto.randomUUID();

  const link = (mudar: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ situacao, campanha, ...mudar })) if (v) p.set(k, v);
    return `/admin/ganhos?${p.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="Ganhos"
        description="Calcule os ganhos a partir das views verificadas, revise e aprove. Só o que você aprova entra no saldo dos editores."
      />
      <FinanceTabs ativa="ganhos" />
      {user.isDemo && <DemoBanner className="mb-4">Números fictícios. No modo demonstração nada é salvo.</DemoBanner>}

      <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Resumo label={`Pendentes (${resumo.pendentesQtd})`} valor={formatBRL(resumo.pendentes)} destaque={resumo.pendentesQtd > 0} />
        <Resumo label="Aprovados (total)" valor={formatBRL(resumo.aprovados)} />
        <Resumo label="Saldo dos editores" valor={formatBRL(resumo.saldoEditores)} />
        <Resumo label="Views abaixo do pago" valor={formatNumber(resumo.alertasViews)} alerta={resumo.alertasViews > 0} />
      </dl>

      {/* 1. Calcular */}
      <Card className="mb-6">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <Calculator aria-hidden className="h-4 w-4 text-gold-400" /> 1. Calcular ganhos
            </span>
          }
          description="Usa a base para pagamento de cada publicação aprovada (uma leitura verificada, nunca a soma). Respeita meta mínima, orçamento e limite individual. Os ganhos ficam PENDENTES até você aprovar."
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Form action="/admin/ganhos" className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-end">
            <input type="hidden" name="situacao" value={situacao} />
            <div className="flex-1">
              <FilterSelect label="Campanha" name="campanha" valor={campanha}>
                <option value="">Todas as campanhas</option>
                {campanhas
                  .filter((c) => c.status !== "rascunho")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
              </FilterSelect>
            </div>
            <Button type="submit" variant="secondary" className="h-11">
              Ver prévia
            </Button>
          </Form>
          <ConfirmAction
            action={gerarGanhos}
            campos={{ campanha: campanha ?? "" }}
            label={`Calcular agora (${prontos.length})`}
            icon={<Calculator aria-hidden className="h-4 w-4" />}
            variant="primary"
            titulo="Calcular ganhos agora?"
            descricao={
              <>
                {nomeCampanha ? (
                  <>
                    Campanha <strong className="text-ink-100">{nomeCampanha}</strong>.
                  </>
                ) : (
                  <>Todas as campanhas.</>
                )}{" "}
                Pela prévia, <strong className="text-ink-100">{prontos.length}</strong> publicação(ões) têm valor novo (cerca de{" "}
                <strong className="text-gold-300">{formatBRL(prontos.reduce((s, p) => s + p.valor, 0))}</strong>). O valor fica
                reservado no orçamento como <strong className="text-ink-100">pendente</strong>: nada vai para o saldo antes da
                sua aprovação.
              </>
            }
            confirmar="Calcular"
          />
        </div>

        {alertas.length > 0 && (
          <div className="mt-4 flex gap-2 rounded-xl border border-danger-400/30 bg-danger-900 px-4 py-3 text-sm text-danger-400">
            <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              {alertas.length} publicação(ões) com views verificadas <strong>abaixo do que já foi calculado</strong>. Nada é
              descontado sozinho: se precisar, faça um{" "}
              <a href="#ajuste" className="font-semibold underline">
                ajuste manual
              </a>{" "}
              com justificativa.
            </p>
          </div>
        )}

        <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-ink-400">
          Prévia ({previa.length} publicação(ões) aprovada(s))
        </h3>
        {previa.length === 0 ? (
          <p className="text-sm text-ink-400">Nenhuma publicação aprovada nesta seleção.</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-ink-700 text-xs uppercase tracking-wider text-ink-400">
                <tr>
                  <th scope="col" className="px-3 py-2.5 font-medium">Publicação</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Base (views)</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Já calculado até</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Situação</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Valor novo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {ordenarPrevia(previa).map((p) => (
                  <LinhaDaPrevia key={p.publicacaoId} p={p} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* 2. Revisar e aprovar */}
      <Card className="mb-6">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <CircleCheck aria-hidden className="h-4 w-4 text-gold-400" /> 2. Revisar e aprovar
            </span>
          }
          description="Aprovar credita o valor no saldo do editor (uma única vez, no extrato). Cancelar devolve o valor ao orçamento."
        />
        <nav aria-label="Situação dos ganhos" className="mb-4 flex flex-wrap gap-2">
          {SITUACOES.map((s) => (
            <FilterChip key={s.id} href={link({ situacao: s.id, pagina: undefined })} ativo={s.id === situacao}>
              {s.label}
            </FilterChip>
          ))}
        </nav>
        {itens.length === 0 ? (
          <div className="flex flex-col items-center py-10 text-center">
            <Inbox aria-hidden className="h-8 w-8 text-ink-500" />
            <p className="mt-3 font-semibold">
              {situacao === "pendente" ? "Nenhum ganho esperando aprovação" : "Nada por aqui"}
            </p>
          </div>
        ) : situacao === "pendente" ? (
          <PendingEarnings itens={itens} />
        ) : (
          <ul className="divide-y divide-ink-700/60">
            {itens.map((g) => (
              <li key={g.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-ink-100">{g.titulo}</p>
                  <p className="text-xs text-ink-400">
                    {g.campanha} · {g.editor} · views {formatNumber(g.viewsDe)} → {formatNumber(g.viewsAte)}
                  </p>
                  <p className="text-xs text-ink-500">
                    {g.aprovadoEm ? `Aprovado em ${formatDataHoraBR(g.aprovadoEm)}${g.aprovadoPor ? ` por ${g.aprovadoPor}` : ""}` : `Calculado em ${formatDataHoraBR(g.criadoEm)}`}
                  </p>
                  {g.motivoCancelamento && <p className="text-xs text-ink-400">Motivo: {g.motivoCancelamento}</p>}
                </div>
                <div className="text-right">
                  <p className="font-semibold tabular">{formatBRL(g.valor)}</p>
                  <Badge tone={ROTULO_GANHO[g.situacao].tone}>{ROTULO_GANHO[g.situacao].label}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
        {totalPaginas > 1 && (
          <nav aria-label="Páginas" className="mt-4 flex items-center justify-between text-sm">
            {pagina > 1 ? (
              <Link href={link({ pagina: String(pagina - 1) })} className="font-semibold text-gold-400 hover:text-gold-300">
                ← Anteriores
              </Link>
            ) : (
              <span />
            )}
            <span className="text-ink-400">
              Página {pagina} de {totalPaginas}
            </span>
            {pagina < totalPaginas ? (
              <Link href={link({ pagina: String(pagina + 1) })} className="font-semibold text-gold-400 hover:text-gold-300">
                Próximas →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </Card>

      {/* 3. Ajuste manual */}
      <Card id="ajuste" className="scroll-mt-24">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <Scale aria-hidden className="h-4 w-4 text-gold-400" /> Ajuste manual de saldo
            </span>
          }
          description="Para correções (ex.: views que caíram depois do pagamento) ou bônus combinados. Fica no extrato do editor com o seu nome e o motivo."
        />
        <AdjustBalanceForm editores={editores} chave={chaveAjuste} inicial={texto(sp.ajustar)} />
      </Card>
    </>
  );
}

const ORDEM: Record<string, number> = { pronto: 0, views_cairam: 1, divergente: 2 };
function ordenarPrevia(l: LinhaPrevia[]) {
  return [...l].sort((a, b) => (ORDEM[a.motivo] ?? 9) - (ORDEM[b.motivo] ?? 9));
}

function LinhaDaPrevia({ p }: { p: LinhaPrevia }) {
  const r = ROTULO_MOTIVO[p.motivo] ?? { label: p.motivo, tone: "neutral" as const };
  return (
    <tr className="align-top">
      <td className="px-3 py-2.5">
        <Link href={`/admin/validacao/${p.publicacaoId}#visualizacoes`} className="font-medium text-ink-100 hover:text-gold-300">
          {p.titulo}
        </Link>
        <p className="text-xs text-ink-400">
          {p.campanha} · {p.editor}
        </p>
      </td>
      <td className="whitespace-nowrap px-3 py-2.5 text-right tabular text-ink-200">
        {p.baseViews === null ? "—" : formatNumber(p.baseViews)}
      </td>
      <td className="whitespace-nowrap px-3 py-2.5 text-right tabular text-ink-400">{formatNumber(p.pagoAte)}</td>
      <td className="px-3 py-2.5">
        <Badge tone={r.tone}>{r.label}</Badge>
        {p.limitadoPor && <p className="mt-1 text-xs text-info-400">{ROTULO_LIMITE[p.limitadoPor]}</p>}
        {p.motivo === "views_cairam" && (
          <Link href={`/admin/ganhos?ajustar=${p.editorId}#ajuste`} className="mt-1 block text-xs font-semibold text-gold-400 hover:text-gold-300">
            Ajustar saldo do editor
          </Link>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular text-gold-300">
        {p.motivo === "pronto" ? formatBRL(p.valor) : "—"}
      </td>
    </tr>
  );
}

function Resumo({ label, valor, destaque = false, alerta = false }: { label: string; valor: string; destaque?: boolean; alerta?: boolean }) {
  return (
    <div className={alerta ? "surface border-danger-400/40 px-4 py-3" : "surface px-4 py-3"}>
      <dt className="text-xs uppercase tracking-wider text-ink-400">{label}</dt>
      <dd
        className={
          destaque
            ? "mt-1 font-display text-2xl font-bold tabular text-gold-gradient"
            : alerta
              ? "mt-1 font-display text-2xl font-bold tabular text-danger-400"
              : "mt-1 font-display text-2xl font-bold tabular"
        }
      >
        {valor}
      </dd>
    </div>
  );
}
