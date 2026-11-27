import { ArrowLeft, Archive, Coins, Eye } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DashboardSkeleton } from "@/components/dashboard/shared";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { requireAdmin } from "@/lib/auth/session";
import { formatDataHoraBR, formatDateBR } from "@/lib/dates";
import { formatBRL } from "@/lib/format";
import { buscarAssinante, historicoAdmin, type PeriodoAdmin } from "@/lib/subscriptions/admin";

export const metadata: Metadata = { title: "Editor" };

type Props = PageProps<"/admin/editores/[userId]">;

export default function EditorPage({ params }: Props) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Editor params={params} />
    </Suspense>
  );
}

async function Editor({ params }: Pick<Props, "params">) {
  const user = await requireAdmin();
  const { userId } = await params;
  const editor = await buscarAssinante(userId);
  if (!editor) notFound();
  const historico = await historicoAdmin(editor.userId);

  return (
    <>
      <Link href="/admin/editores" className="mb-5 inline-flex items-center gap-1.5 text-sm text-ink-400 hover:text-ink-100">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Todos os editores
      </Link>
      {user.isDemo && <DemoBanner className="mb-4">Editor fictício.</DemoBanner>}

      <div className="mb-6">
        <Badge tone="ok" dot>
          Acesso completo (gratuito)
        </Badge>
        <h1 className="mt-3 font-display text-2xl font-bold tracking-tight sm:text-3xl">{editor.nome}</h1>
        <p className="mt-1 text-sm text-ink-400">
          {editor.email ?? "—"} · cadastrado em {formatDateBR(editor.cadastradoEm)}
        </p>
        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          <Link href={`/admin/ganhos?ajustar=${editor.userId}#ajuste`} className="inline-flex items-center gap-1.5 font-semibold text-gold-400 hover:text-gold-300">
            <Coins aria-hidden className="h-4 w-4" /> Saldo e ajustes
          </Link>
          <Link href={`/admin/visualizacoes?filtro=todas&editor=${editor.userId}`} className="inline-flex items-center gap-1.5 font-semibold text-gold-400 hover:text-gold-300">
            <Eye aria-hidden className="h-4 w-4" /> Publicações e views
          </Link>
        </div>
      </div>

      {historico.length > 0 && (
        <Card>
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <Archive aria-hidden className="h-4 w-4 text-ink-400" /> Assinaturas antigas (só histórico)
              </span>
            }
            description="A plataforma agora é gratuita. Estes registros de quando havia assinatura ficam guardados só para auditoria e não mudam nada no acesso."
          />
          <div className="relative -mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-ink-700 text-xs uppercase tracking-wider text-ink-400">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Plano</th>
                  <th scope="col" className="px-3 py-3 font-medium">Período</th>
                  <th scope="col" className="px-3 py-3 font-medium">Valor pago</th>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Registro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {historico.map((p) => (
                  <LinhaHistorico key={p.id} p={p} />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

function LinhaHistorico({ p }: { p: PeriodoAdmin }) {
  return (
    <tr className="align-top">
      <td className="px-5 py-3 text-ink-200 sm:px-6">{p.plano}</td>
      <td className="whitespace-nowrap px-3 py-3 text-ink-300">
        {p.inicio && p.fim ? (
          <>
            {formatDateBR(p.inicio)} <span className="text-ink-400">até {formatDateBR(p.fim)}</span>
          </>
        ) : (
          "—"
        )}
      </td>
      <td className="px-3 py-3 tabular text-ink-300">{formatBRL(p.precoCentavos)}</td>
      <td className="max-w-xs px-5 py-3 text-xs text-ink-400 sm:px-6">
        {formatDataHoraBR(p.registradaEm)}
        {p.ativadaPor && <> · por {p.ativadaPor}</>}
        {p.referencia && <span className="mt-0.5 block break-all">Comprovante: {p.referencia}</span>}
        {p.motivoCancelamento && <span className="mt-0.5 block">Cancelada: {p.motivoCancelamento}</span>}
      </td>
    </tr>
  );
}
