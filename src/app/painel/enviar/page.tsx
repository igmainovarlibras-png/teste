import { Eye, ExternalLink, Megaphone, MessageSquareWarning, Send } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DashboardSkeleton, RedeBadge } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { SubmissionStatus } from "@/components/submissions/submission-status";
import { SubmitForm } from "@/components/submissions/submit-form";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { requireUser } from "@/lib/auth/session";
import { formatDataHoraBR } from "@/lib/dates";
import { formatNumber } from "@/lib/format";
import { campanhasParaEnvio, minhasPublicacoes, type PublicacaoEditor } from "@/lib/submissions/data";
import { ROTULO_PUBLICACAO } from "@/lib/submissions/status";

export const metadata: Metadata = { title: "Enviar publicação" };

export default function EnviarPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Enviar />
    </Suspense>
  );
}

async function Enviar() {
  const user = await requireUser();
  const publicacoes = await minhasPublicacoes();

  return (
    <>
      <PageHeader
        title="Enviar publicação"
        description="Envie o link do seu corte já publicado para a equipe validar. Acompanhe aqui a situação de cada envio."
      />
      {user.isDemo && <DemoBanner className="mb-6">Publicações fictícias do modo demonstração.</DemoBanner>}

      {/* Gratuito: basta participar da campanha (o servidor e o banco conferem). */}
      <FormularioEnvio />

      {/* Histórico de todas as publicações do editor. */}
      <section aria-labelledby="minhas-publicacoes" className="mt-8">
        <h2 id="minhas-publicacoes" className="mb-4 font-display text-lg font-semibold">
          Minhas publicações <span className="text-sm font-normal text-ink-400">({publicacoes.length})</span>
        </h2>
        {publicacoes.length === 0 ? (
          <Card className="py-10 text-center text-sm text-ink-400">Você ainda não enviou nenhuma publicação.</Card>
        ) : (
          <ul className="space-y-3">
            {publicacoes.map((p) => (
              <ItemPublicacao key={p.id} p={p} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

async function FormularioEnvio() {
  const campanhas = await campanhasParaEnvio();
  if (campanhas.length === 0) {
    return (
      <Card className="flex flex-col items-center py-12 text-center">
        <Megaphone aria-hidden className="h-8 w-8 text-ink-500" />
        <p className="mt-3 font-semibold">Participe de uma campanha primeiro</p>
        <p className="mt-1 max-w-sm text-sm text-ink-400">
          Só dá para enviar publicações nas campanhas em que você participa.
        </p>
        <ButtonLink href="/painel/campanhas" className="mt-5">
          Ver campanhas
        </ButtonLink>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Send aria-hidden className="h-4 w-4 text-gold-400" /> Nova publicação
          </span>
        }
        description="Escolha a campanha, a rede e cole o link do vídeo publicado."
      />
      <SubmitForm campanhas={campanhas} />
    </Card>
  );
}

function ItemPublicacao({ p }: { p: PublicacaoEditor }) {
  const r = ROTULO_PUBLICACAO[p.status];
  const comMotivo = (p.status === "recusada" || p.status === "removida") && p.motivo;
  return (
    <li className="surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-ink-100">{p.titulo}</p>
          <p className="mt-0.5 text-sm text-ink-400">{p.campanha}</p>
        </div>
        <SubmissionStatus status={p.status} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-400">
        <RedeBadge rede={p.rede} />
        <a
          href={p.link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-gold-400 hover:text-gold-300"
        >
          Abrir publicação <ExternalLink aria-hidden className="h-3 w-3" />
        </a>
        <span>Enviada em {formatDataHoraBR(p.enviadaEm)}</span>
        {p.revisadaEm && p.status !== "aguardando" && <span>Atualizada em {formatDataHoraBR(p.revisadaEm)}</span>}
      </div>

      {comMotivo ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-danger-400/30 bg-danger-900 px-3.5 py-2.5 text-sm text-danger-400">
          <MessageSquareWarning aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong className="font-semibold">Motivo:</strong> {p.motivo}
          </span>
        </p>
      ) : (
        <p className="mt-3 text-sm text-ink-400">{r.explicacao}</p>
      )}

      <Link href="/painel/views" className="mt-2 inline-flex items-center gap-1.5 text-xs text-ink-400 hover:text-ink-100">
        <Eye aria-hidden className="h-3.5 w-3.5" />
        {p.viewsVerificadas !== null
          ? `${formatNumber(p.viewsVerificadas)} visualizações verificadas`
          : "Visualizações: ainda não verificadas"}
        {" · acompanhar views →"}
      </Link>
    </li>
  );
}
