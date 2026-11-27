import { ArrowLeft, ExternalLink, Film, ImageOff, Trash2, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CampaignForm } from "@/components/admin/campaign-form";
import { ConfirmAction } from "@/components/admin/confirm-action";
import { FileUpload } from "@/components/admin/file-upload";
import { StatusActions } from "@/components/admin/status-actions";
import { FormMessage } from "@/components/auth/form-message";
import { CampaignCover } from "@/components/campaigns/campaign-cover";
import { CampaignStatus } from "@/components/campaigns/campaign-status";
import { DashboardSkeleton } from "@/components/dashboard/shared";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { requireAdmin } from "@/lib/auth/session";
import { removerCapa, removerVideo } from "@/lib/campaigns/admin-actions";
import {
  buscarCampanhaAdmin,
  listarParticipantesAdmin,
  listarVideosAdmin,
  type ParticipanteAdmin,
  type VideoAdmin,
} from "@/lib/campaigns/admin";
import { formatBytes } from "@/lib/campaigns/arquivos";
import { travaDaCampanha, valoresDaCampanha } from "@/lib/campaigns/form";
import { formatDataHoraBR } from "@/lib/dates";

export const metadata: Metadata = { title: "Gerenciar campanha" };

type Props = PageProps<"/admin/campanhas/[id]">;

export default function GerenciarCampanhaPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Gerenciar params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Gerenciar({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const user = await requireAdmin();
  const { id } = await params;
  const campanha = await buscarCampanhaAdmin(id);
  if (!campanha) notFound();

  const [videos, participantes, sp] = await Promise.all([
    listarVideosAdmin(campanha.id),
    listarParticipantesAdmin(campanha.id),
    searchParams,
  ]);
  const trava = travaDaCampanha(campanha.status, campanha.participantes);
  const semEnvio = user.isDemo ? "No modo demonstração não é possível enviar arquivos." : undefined;

  return (
    <>
      <Link
        href="/admin/campanhas"
        className="mb-5 inline-flex items-center gap-1.5 text-sm text-ink-400 hover:text-ink-100"
      >
        <ArrowLeft aria-hidden className="h-4 w-4" /> Todas as campanhas
      </Link>

      {user.isDemo && (
        <DemoBanner className="mb-4">Campanha fictícia. No modo demonstração nada é salvo nem enviado.</DemoBanner>
      )}
      {sp.criada === "1" && (
        <div className="mb-4">
          <FormMessage tone="ok">
            Rascunho criado! Agora adicione a capa e os vídeos originais. Quando estiver tudo certo, clique em Publicar.
          </FormMessage>
        </div>
      )}

      {/* Cabeçalho: situação + ações de ciclo de vida */}
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <CampaignStatus status={campanha.status} />
            <Badge tone="neutral">
              <Users aria-hidden className="h-3 w-3" /> {campanha.participantes} participante(s)
            </Badge>
            <Badge tone="neutral">
              <Film aria-hidden className="h-3 w-3" /> {campanha.videos} vídeo(s)
            </Badge>
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold tracking-tight sm:text-3xl">{campanha.nome}</h1>
          {campanha.status !== "rascunho" && (
            <Link
              href={`/painel/campanhas/${campanha.id}`}
              className="mt-2 inline-flex items-center gap-1.5 text-sm text-gold-400 hover:text-gold-300"
            >
              Ver como o editor vê <ExternalLink aria-hidden className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
        <StatusActions id={campanha.id} status={campanha.status} participantes={campanha.participantes} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
        <div className="min-w-0">
          <CampaignForm campanhaId={campanha.id} inicial={valoresDaCampanha(campanha)} trava={trava} />
        </div>

        <aside className="space-y-6">
          <Card>
            <CardHeader title="Capa" description="Aparece na vitrine para todos os editores logados." />
            <CampaignCover url={campanha.capaUrl} nome={campanha.nome} className="mb-4 rounded-xl" priority />
            <FileUpload
              campanhaId={campanha.id}
              tipo="capa"
              label={campanha.temCapa ? "Trocar capa" : "Enviar capa"}
              bloqueado={semEnvio}
            />
            {campanha.temCapa && (
              <ConfirmAction
                action={removerCapa}
                campos={{ id: campanha.id }}
                label="Remover capa"
                icon={<ImageOff aria-hidden className="h-4 w-4" />}
                variant="ghost"
                size="sm"
                titulo="Remover a capa?"
                descricao="A imagem é apagada do armazenamento e a campanha volta a mostrar a capa padrão."
                confirmar="Remover"
                perigo
                className="mt-3"
              />
            )}
          </Card>

          <Card id="videos" className="scroll-mt-24">
            <CardHeader
              title="Vídeos originais"
              description="Armazenamento privado: só os editores que participam desta campanha conseguem baixar."
              action={<Badge tone="gold">{videos.length}</Badge>}
            />
            <ListaVideos videos={videos} demo={user.isDemo} />
            <div className="mt-4">
              <FileUpload campanhaId={campanha.id} tipo="video" label="Adicionar vídeos" bloqueado={semEnvio} />
            </div>
          </Card>
        </aside>
      </div>

      <Card id="participantes" className="mt-6 scroll-mt-24">
        <CardHeader
          title="Participantes"
          description="Quem entrou nesta campanha, quando entrou e a situação de cada um."
          action={<Badge tone="neutral">{participantes.length}</Badge>}
        />
        <TabelaParticipantes participantes={participantes} demo={user.isDemo} />
      </Card>
    </>
  );
}

function ListaVideos({ videos, demo }: { videos: VideoAdmin[]; demo: boolean }) {
  if (videos.length === 0) {
    return <p className="text-sm text-ink-400">Nenhum vídeo enviado ainda.</p>;
  }
  return (
    <ul className="divide-y divide-ink-700/60">
      {videos.map((v) => (
        <li key={v.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm">
              <Film aria-hidden className="h-4 w-4 shrink-0 text-gold-400" />
              {v.url ? (
                <a href={v.url} target="_blank" rel="noopener noreferrer" className="truncate hover:text-gold-300">
                  {v.titulo}
                </a>
              ) : (
                <span className="truncate">{v.titulo}</span>
              )}
            </p>
            <p className="mt-0.5 pl-6 text-xs text-ink-400">
              {demo ? "arquivo demo" : `${v.tamanhoBytes ? formatBytes(v.tamanhoBytes) : "—"} · ${formatDataHoraBR(v.enviadoEm)}`}
            </p>
          </div>
          <ConfirmAction
            action={removerVideo}
            campos={{ id: v.id }}
            label="Remover"
            icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />}
            variant="ghost"
            size="sm"
            titulo="Remover este vídeo?"
            descricao={
              <>
                <strong className="text-ink-100">{v.titulo}</strong> será apagado do armazenamento e some da biblioteca dos
                editores. Isso não pode ser desfeito.
              </>
            }
            confirmar="Remover vídeo"
            perigo
            className="shrink-0"
          />
        </li>
      ))}
    </ul>
  );
}

function TabelaParticipantes({ participantes, demo }: { participantes: ParticipanteAdmin[]; demo: boolean }) {
  if (participantes.length === 0) {
    return (
      <p className="text-sm text-ink-400">
        Ninguém participa ainda. Assim que a campanha for publicada, qualquer editor pode entrar.
      </p>
    );
  }
  return (
    <div className="relative -mx-5 overflow-x-auto sm:-mx-6">
      <table className="w-full min-w-[520px] text-left text-sm">
        <thead className="border-b border-ink-700 text-xs uppercase tracking-wider text-ink-400">
          <tr>
            <th scope="col" className="px-5 py-3 font-medium sm:px-6">Editor</th>
            <th scope="col" className="px-3 py-3 font-medium">Entrou em</th>
            <th scope="col" className="px-5 py-3 font-medium sm:px-6">Participação</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-700/60">
          {participantes.map((p) => (
            <tr key={p.userId}>
              <td className="px-5 py-3 sm:px-6">
                <p className="font-medium text-ink-100">{p.nome}</p>
                <p className="text-xs text-ink-400">{p.email ?? (demo ? "e-mail fictício" : "—")}</p>
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-ink-300">{formatDataHoraBR(p.entrouEm)}</td>
              <td className="px-5 py-3 sm:px-6">
                <Badge tone={p.situacao === "ativa" ? "ok" : "danger"} dot>
                  {p.situacao === "ativa" ? "Ativa" : "Removida"}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
