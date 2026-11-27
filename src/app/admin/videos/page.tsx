import { CloudUpload, Megaphone, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { CampaignCover } from "@/components/campaigns/campaign-cover";
import { CampaignStatus } from "@/components/campaigns/campaign-status";
import { DashboardSkeleton } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { requireAdmin } from "@/lib/auth/session";
import { listarCampanhasAdmin } from "@/lib/campaigns/admin";

export const metadata: Metadata = { title: "Upload de vídeos" };

export default function UploadVideosPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <UploadVideos />
    </Suspense>
  );
}

const ORDEM = { ativa: 0, pausada: 1, rascunho: 2, encerrada: 3 } as const;

async function UploadVideos() {
  const user = await requireAdmin();
  const campanhas = (await listarCampanhasAdmin()).sort((a, b) => ORDEM[a.status] - ORDEM[b.status]);

  return (
    <>
      <PageHeader
        title="Upload de vídeos"
        description="Escolha a campanha para enviar os vídeos originais que os editores vão cortar."
      />
      {user.isDemo && <DemoBanner className="mb-4">Campanhas fictícias. No modo demonstração nada é enviado.</DemoBanner>}

      <p className="mb-6 flex items-start gap-2 rounded-xl border border-ink-700 bg-ink-900 px-4 py-3 text-sm text-ink-300">
        <ShieldCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
        Os arquivos ficam num armazenamento privado, sem link público. Só baixa quem participa da campanha (participar é
        gratuito) — e cada link de download vale por 1 hora.
      </p>

      {campanhas.length === 0 ? (
        <Card className="flex flex-col items-center py-14 text-center">
          <Megaphone aria-hidden className="h-8 w-8 text-ink-500" />
          <p className="mt-3 font-semibold">Crie uma campanha primeiro</p>
          <ButtonLink href="/admin/campanhas/nova" className="mt-5">
            Nova campanha
          </ButtonLink>
        </Card>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {campanhas.map((c) => (
            <li key={c.id} className="surface flex flex-col overflow-hidden">
              <CampaignCover url={c.capaUrl} nome={c.nome} />
              <div className="flex flex-1 flex-col p-5">
                <CampaignStatus status={c.status} />
                <p className="mt-2 font-display font-semibold leading-snug">{c.nome}</p>
                <p className="mt-1 text-sm text-ink-400">
                  {c.videos === 0 ? "Nenhum vídeo enviado" : `${c.videos} vídeo(s) enviado(s)`}
                </p>
                <div className="mt-auto pt-4">
                  <ButtonLink
                    href={`/admin/campanhas/${c.id}#videos`}
                    variant={c.videos === 0 && c.status !== "encerrada" ? "primary" : "secondary"}
                    size="sm"
                  >
                    <CloudUpload aria-hidden className="h-4 w-4" /> Gerenciar vídeos
                  </ButtonLink>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
