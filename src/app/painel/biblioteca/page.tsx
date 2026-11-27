import { Clapperboard, Download, Film } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CampaignStatus } from "@/components/campaigns/campaign-status";
import { DashboardSkeleton } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { requireUser } from "@/lib/auth/session";
import { formatBytes } from "@/lib/campaigns/arquivos";
import { listarCampanhas, listarMateriais, minhasParticipacoes } from "@/lib/campaigns/data";

export const metadata: Metadata = { title: "Biblioteca de vídeos" };

export default function BibliotecaPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Biblioteca />
    </Suspense>
  );
}

async function Biblioteca() {
  const user = await requireUser();
  const [campanhas, participacoes] = await Promise.all([listarCampanhas(), minhasParticipacoes()]);
  const header = (
    <PageHeader
      title="Biblioteca de vídeos"
      description="Os vídeos originais das campanhas em que você participa, prontos para cortar. É gratuito."
    />
  );

  // Editor: só as campanhas em que participa (o banco/Storage conferem de novo). Admin: todas.
  const visiveis =
    user.role === "admin" ? campanhas : campanhas.filter((c) => participacoes.get(c.id)?.situacao === "ativa");
  const acessos = await Promise.all(visiveis.map((c) => listarMateriais(c.id)));

  return (
    <>
      {header}
      {user.isDemo && <DemoBanner className="mb-6">Arquivos fictícios do modo demonstração.</DemoBanner>}
      {visiveis.length === 0 ? (
        <Card className="flex flex-col items-center py-14 text-center">
          <Clapperboard aria-hidden className="h-8 w-8 text-ink-500" />
          <p className="mt-3 font-semibold">Você ainda não participa de nenhuma campanha</p>
          <p className="mt-1 max-w-sm text-sm text-ink-400">
            Escolha uma campanha e clique em “Participar”: os vídeos originais dela aparecem aqui.
          </p>
          <ButtonLink href="/painel/campanhas" className="mt-5">
            Ver campanhas
          </ButtonLink>
        </Card>
      ) : (
        <div className="space-y-4">
          {visiveis.map((c, i) => {
            const acesso = acessos[i];
            const lista = acesso.estado === "liberado" ? acesso.materiais : [];
            return (
              <Card key={c.id}>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <CampaignStatus status={c.status} />
                    <Link
                      href={`/painel/campanhas/${c.id}`}
                      className="truncate font-display font-semibold hover:text-gold-300"
                    >
                      {c.nome}
                    </Link>
                  </div>
                  <span className="text-xs text-ink-400">{lista.length} arquivo(s)</span>
                </div>
                {lista.length === 0 ? (
                  <p className="text-sm text-ink-400">Nenhum vídeo enviado ainda.</p>
                ) : (
                  <ul className="divide-y divide-ink-700/60">
                    {lista.map((m) => (
                      <li key={m.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                        <span className="flex min-w-0 items-center gap-3">
                          <Film aria-hidden className="h-4 w-4 shrink-0 text-gold-400" />
                          <span className="min-w-0">
                            <span className="block truncate text-sm">{m.titulo}</span>
                            {m.tamanhoBytes && <span className="text-xs text-ink-400">{formatBytes(m.tamanhoBytes)}</span>}
                          </span>
                        </span>
                        {m.url ? (
                          <a
                            href={m.url}
                            className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-gold-400 hover:text-gold-300"
                          >
                            <Download aria-hidden className="h-4 w-4" /> Baixar
                          </a>
                        ) : (
                          <span className="shrink-0 text-xs text-ink-500">
                            {user.isDemo ? "arquivo demo" : "indisponível"}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
