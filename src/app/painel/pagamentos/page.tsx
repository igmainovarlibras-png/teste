import { FileText, Receipt } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardSkeleton } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { requireUser } from "@/lib/auth/session";
import { formatDataHoraBR } from "@/lib/dates";
import { meuExtrato, meusSaques } from "@/lib/finance/data";
import { ROTULO_MOVIMENTO, ROTULO_SAQUE, ROTULO_TIPO_CHAVE, formatarChavePix, ehTipoChavePix } from "@/lib/finance/regras";
import { formatBRL } from "@/lib/format";

export const metadata: Metadata = { title: "Histórico de pagamentos" };

export default function PagamentosPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Pagamentos />
    </Suspense>
  );
}

async function Pagamentos() {
  const user = await requireUser();
  const [saques, extrato] = await Promise.all([meusSaques(), meuExtrato()]);

  return (
    <>
      <PageHeader
        title="Histórico de pagamentos"
        description="Seus saques e o extrato completo da carteira. Nada aqui pode ser alterado ou apagado."
      />
      {user.isDemo && <DemoBanner className="mb-6">Valores fictícios do modo demonstração.</DemoBanner>}

      <Card>
        <CardHeader title="Saques via Pix" />
        {saques.length === 0 ? (
          <p className="text-sm text-ink-400">Você ainda não pediu nenhum saque.</p>
        ) : (
          <ul className="space-y-3">
            {saques.map((s) => {
              const r = ROTULO_SAQUE[s.situacao];
              return (
                <li key={s.id} className="rounded-xl border border-ink-700 bg-ink-900 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-display text-lg font-bold tabular">{formatBRL(s.valor)}</p>
                    <Badge tone={r.tone} dot>
                      {r.label}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-ink-300">
                    {ehTipoChavePix(s.tipoChave) ? ROTULO_TIPO_CHAVE[s.tipoChave] : s.tipoChave}:{" "}
                    <span className="break-all text-ink-100">{formatarChavePix(s.tipoChave, s.chave)}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-ink-400">
                    Pedido em {formatDataHoraBR(s.pedidoEm)}
                    {s.pagoEm && <> · pago em {formatDataHoraBR(s.pagoEm)}</>}
                  </p>
                  {s.referencia && (
                    <p className="mt-1 text-xs text-ink-300">
                      Código do Pix: <span className="break-all font-mono text-ink-100">{s.referencia}</span>
                    </p>
                  )}
                  {s.comprovanteUrl && (
                    <a
                      href={s.comprovanteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-gold-400 hover:text-gold-300"
                    >
                      <FileText aria-hidden className="h-3.5 w-3.5" /> Ver comprovante
                    </a>
                  )}
                  {s.situacao === "recusado" && s.motivo && <p className="mt-1 text-xs text-ink-400">Motivo: {s.motivo}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card className="mt-6 p-0 sm:p-0">
        <div className="px-5 pt-5 sm:px-6 sm:pt-6">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <Receipt aria-hidden className="h-4 w-4 text-gold-400" /> Extrato
              </span>
            }
            description="Toda entrada e saída do seu saldo disponível, com o saldo depois de cada movimento."
          />
        </div>
        {extrato.length === 0 ? (
          <p className="px-5 pb-6 text-sm text-ink-400 sm:px-6">Nenhuma movimentação ainda.</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-y border-ink-700 text-xs uppercase tracking-wider text-ink-400">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Data</th>
                  <th scope="col" className="px-3 py-3 font-medium">Movimento</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Valor</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium sm:px-6">Saldo depois</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {extrato.map((m) => (
                  <tr key={m.id} className="align-top">
                    <td className="whitespace-nowrap px-5 py-3 text-ink-300 sm:px-6">{formatDataHoraBR(m.em)}</td>
                    <td className="px-3 py-3">
                      <p className="text-ink-100">{ROTULO_MOVIMENTO[m.tipo]}</p>
                      {m.descricao && m.descricao !== ROTULO_MOVIMENTO[m.tipo] && (
                        <p className="text-xs text-ink-400">{m.descricao}</p>
                      )}
                    </td>
                    <td className={m.valor < 0 ? "whitespace-nowrap px-3 py-3 text-right tabular text-danger-400" : "whitespace-nowrap px-3 py-3 text-right tabular text-ok-400"}>
                      {m.valor < 0 ? "−" : "+"}
                      {formatBRL(Math.abs(m.valor))}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right tabular text-ink-200 sm:px-6">{formatBRL(m.saldoDepois)}</td>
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
