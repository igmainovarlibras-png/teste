import { Clock, Coins, Info, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DashboardSkeleton, RedeBadge } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { StatCard } from "@/components/ui/stat-card";
import { requireUser } from "@/lib/auth/session";
import { formatDataHoraBR } from "@/lib/dates";
import { meusGanhos } from "@/lib/finance/data";
import { ROTULO_GANHO, ROTULO_LIMITE } from "@/lib/finance/regras";
import { formatBRL, formatNumber } from "@/lib/format";

export const metadata: Metadata = { title: "Ganhos" };

export default function GanhosPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Ganhos />
    </Suspense>
  );
}

async function Ganhos() {
  const user = await requireUser();
  const ganhos = await meusGanhos();
  const soma = (s: string[]) => ganhos.filter((g) => s.includes(g.situacao)).reduce((t, g) => t + g.valor, 0);

  // Total por campanha (só o que não foi cancelado).
  const porCampanha = new Map<string, { aprovado: number; pendente: number }>();
  for (const g of ganhos) {
    if (g.situacao === "cancelado") continue;
    const c = porCampanha.get(g.campanha) ?? { aprovado: 0, pendente: 0 };
    if (g.situacao === "pendente") c.pendente += g.valor;
    else c.aprovado += g.valor;
    porCampanha.set(g.campanha, c);
  }

  return (
    <>
      <PageHeader title="Ganhos" description="Quanto cada publicação sua rendeu, calculado sobre as views verificadas." />
      {user.isDemo && <DemoBanner className="mb-6">Valores fictícios do modo demonstração.</DemoBanner>}

      <section aria-label="Totais" className="grid grid-cols-2 gap-3 sm:gap-4">
        <StatCard label="Aprovados (no saldo)" icon={Wallet} highlight value={formatBRL(soma(["aprovado", "pago"]))} />
        <StatCard label="Pendentes" icon={Clock} value={formatBRL(soma(["pendente"]))} hint="Aguardando aprovação da equipe" />
      </section>

      <Card className="mt-6">
        <p className="flex gap-3 text-sm text-ink-300">
          <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
          <span>
            O ganho usa a <strong className="text-ink-100">base para pagamento</strong>: uma leitura verificada por
            publicação (conferência da equipe ou API oficial), nunca a soma. Cada cálculo paga só as views novas desde o
            anterior e respeita a meta mínima, o orçamento e o limite individual da campanha. O valor só entra no saldo
            depois que a equipe aprova.
          </span>
        </p>
      </Card>

      {ganhos.length === 0 ? (
        <Card className="mt-6 flex flex-col items-center py-14 text-center">
          <Coins aria-hidden className="h-8 w-8 text-ink-500" />
          <p className="mt-3 font-semibold">Nenhum ganho calculado ainda</p>
          <p className="mt-1 max-w-sm text-sm text-ink-400">
            Os ganhos aparecem depois que a publicação é aprovada, as views são conferidas e a equipe faz o cálculo.
          </p>
          <ButtonLink href="/painel/views" variant="secondary" className="mt-5">
            Acompanhar views
          </ButtonLink>
        </Card>
      ) : (
        <>
          {porCampanha.size > 1 && (
            <Card className="mt-6">
              <h2 className="mb-3 text-sm font-semibold text-ink-200">Por campanha</h2>
              <ul className="divide-y divide-ink-700/60 text-sm">
                {[...porCampanha].map(([nome, v]) => (
                  <li key={nome} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="text-ink-100">{nome}</span>
                    <span className="tabular text-ink-300">
                      <strong className="text-ok-400">{formatBRL(v.aprovado)}</strong>
                      {v.pendente > 0 && <> · {formatBRL(v.pendente)} pendente</>}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <ul className="mt-6 space-y-3">
            {ganhos.map((g) => {
              const r = ROTULO_GANHO[g.situacao];
              return (
                <li key={g.id} className="surface p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink-100">{g.titulo}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-ink-400">
                        {g.campanha} <RedeBadge rede={g.rede} />
                      </p>
                    </div>
                    <div className="text-right">
                      <p className={g.situacao === "cancelado" ? "font-display text-xl font-bold tabular text-ink-500 line-through" : "font-display text-xl font-bold tabular"}>
                        {formatBRL(g.valor)}
                      </p>
                      <Badge tone={r.tone} dot>
                        {r.label}
                      </Badge>
                    </div>
                  </div>
                  <p className="mt-3 text-sm text-ink-300">
                    Views pagas: de <span className="tabular">{formatNumber(g.viewsDe)}</span> até{" "}
                    <span className="tabular">{formatNumber(g.viewsAte)}</span>
                    {g.limitadoPor && <span className="text-info-400"> · {ROTULO_LIMITE[g.limitadoPor] ?? g.limitadoPor}</span>}
                  </p>
                  <p className="mt-1 text-xs text-ink-400">
                    Calculado em {formatDataHoraBR(g.criadoEm)}
                    {g.aprovadoEm && <> · aprovado em {formatDataHoraBR(g.aprovadoEm)}</>}
                  </p>
                  {g.situacao === "pendente" && <p className="mt-1 text-xs text-warn-400">{r.explicacao}</p>}
                  {g.motivoCancelamento && <p className="mt-1 text-xs text-ink-400">Motivo: {g.motivoCancelamento}</p>}
                </li>
              );
            })}
          </ul>
        </>
      )}

      <p className="mt-6 text-sm text-ink-400">
        O saldo aprovado aparece na{" "}
        <Link href="/painel/carteira" className="font-semibold text-gold-400 hover:text-gold-300">
          Carteira
        </Link>
        , onde você pede o saque.
      </p>
    </>
  );
}
