import { CircleCheck, Clock, Hourglass, Info, Receipt, Undo2, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ConfirmAction } from "@/components/admin/confirm-action";
import { DashboardSkeleton } from "@/components/dashboard/shared";
import { WithdrawForm } from "@/components/finance/withdraw-form";
import { PageHeader } from "@/components/layout/app-shell";
import { Card, CardHeader } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { StatCard } from "@/components/ui/stat-card";
import { requireUser } from "@/lib/auth/session";
import { formatDataHoraBR } from "@/lib/dates";
import { cancelarSaque } from "@/lib/finance/actions";
import { minhaCarteira } from "@/lib/finance/data";
import { formatBRL } from "@/lib/format";

export const metadata: Metadata = { title: "Carteira" };

export default function CarteiraPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Carteira />
    </Suspense>
  );
}

async function Carteira() {
  const user = await requireUser();
  const c = await minhaCarteira();
  // Nova chave a cada carregamento: o mesmo envio nunca vira dois pedidos.
  const idem = crypto.randomUUID();

  return (
    <>
      <PageHeader title="Carteira" description="Seu saldo e seus pedidos de saque via Pix." />
      {user.isDemo && <DemoBanner className="mb-6">Valores fictícios do modo demonstração. Nada é salvo.</DemoBanner>}

      <section aria-label="Saldos" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCard
          label="Disponível para saque"
          icon={Wallet}
          highlight
          value={formatBRL(c.disponivel)}
          hint="Ganhos aprovados pela equipe"
          className="col-span-2 lg:col-span-1"
        />
        <StatCard label="Pendente de aprovação" icon={Clock} value={formatBRL(c.pendente)} hint="Calculado, ainda não liberado" />
        <StatCard label="Já sacado" icon={CircleCheck} value={formatBRL(c.sacado)} hint="Total pago via Pix" />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Card>
          {c.saqueAberto ? (
            <>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <Hourglass aria-hidden className="h-4 w-4 text-warn-400" /> Pedido de saque em andamento
                  </span>
                }
                description="A equipe faz o Pix e registra o comprovante. Você só pode ter um pedido aberto por vez."
              />
              <p className="font-display text-3xl font-bold tabular">{formatBRL(c.saqueAberto.valor)}</p>
              <p className="mt-1 text-sm text-ink-400">Pedido em {formatDataHoraBR(c.saqueAberto.em)}</p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <ConfirmAction
                  action={cancelarSaque}
                  campos={{ id: c.saqueAberto.id }}
                  label="Cancelar pedido"
                  icon={<Undo2 aria-hidden className="h-4 w-4" />}
                  variant="secondary"
                  titulo="Cancelar o pedido de saque?"
                  descricao={
                    <>
                      O valor de <strong className="text-ink-100">{formatBRL(c.saqueAberto.valor)}</strong> volta para o seu
                      saldo disponível na hora. Só dá para cancelar enquanto a equipe ainda não pagou.
                    </>
                  }
                  confirmar="Cancelar pedido"
                />
                <Link href="/painel/pagamentos" className="text-sm font-semibold text-gold-400 hover:text-gold-300">
                  Ver histórico
                </Link>
              </div>
            </>
          ) : (
            <>
              <CardHeader title="Pedir saque via Pix" description="O valor sai do seu saldo agora e a equipe faz o Pix." />
              {c.disponivel < c.saqueMinimo ? (
                <p className="rounded-xl border border-ink-700 bg-ink-900 px-4 py-3 text-sm text-ink-300">
                  Você precisa de pelo menos <strong className="text-ink-100">{formatBRL(c.saqueMinimo)}</strong> disponíveis
                  para pedir um saque. Seu saldo agora é {formatBRL(c.disponivel)}.
                </p>
              ) : (
                <WithdrawForm disponivel={c.disponivel} minimo={c.saqueMinimo} idem={idem} />
              )}
            </>
          )}
        </Card>

        <Card>
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <Info aria-hidden className="h-4 w-4 text-gold-400" /> Como funciona
              </span>
            }
          />
          <ol className="space-y-3 text-sm text-ink-300">
            <li>
              <strong className="text-ink-100">1. Views conferidas.</strong> A equipe (ou a API oficial da rede) confere as
              views das suas publicações aprovadas.
            </li>
            <li>
              <strong className="text-ink-100">2. Ganho calculado.</strong> O valor da campanha é aplicado sobre as views
              verificadas e fica <em>pendente</em>.
            </li>
            <li>
              <strong className="text-ink-100">3. Aprovação.</strong> Quando a equipe aprova, o valor entra no saldo
              disponível.
            </li>
            <li>
              <strong className="text-ink-100">4. Saque.</strong> Você pede, a equipe faz o Pix e registra o código. Se não
              puder pagar, o valor volta para o seu saldo.
            </li>
          </ol>
          <p className="mt-4 text-xs text-ink-400">Seu saldo nunca é apagado.</p>
          <div className="mt-4 flex flex-col gap-2 text-sm">
            <Link href="/painel/ganhos" className="font-semibold text-gold-400 hover:text-gold-300">
              Ver meus ganhos →
            </Link>
            <Link href="/painel/pagamentos" className="inline-flex items-center gap-1.5 font-semibold text-gold-400 hover:text-gold-300">
              <Receipt aria-hidden className="h-4 w-4" /> Extrato e pagamentos →
            </Link>
          </div>
        </Card>
      </div>
    </>
  );
}
