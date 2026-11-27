import "server-only";
import { requireUser } from "@/lib/auth/session";
import { listarCampanhas, minhasParticipacoes, motivoFechada, nomesDasCampanhas } from "@/lib/campaigns/data";
import { CAMPANHAS_DEMO } from "@/lib/demo/shared";
import { createClient } from "@/lib/supabase/server";
import type { RedeSocial } from "./links";
import type { StatusPublicacao } from "./status";

/** Publicação como o EDITOR vê (só as dele — o RLS garante). */
export type PublicacaoEditor = {
  id: string;
  campanhaId: string;
  campanha: string;
  rede: RedeSocial;
  link: string;
  titulo: string;
  status: StatusPublicacao;
  motivo: string | null;
  enviadaEm: string;
  revisadaEm: string | null;
  /** Visualizações VERIFICADAS (null = ainda não verificadas). Nunca inventadas. */
  viewsVerificadas: number | null;
  metricasEm: string | null;
};

/** Campanha em que o editor pode (ou não, e por quê) enviar publicação. */
export type CampanhaEnvio = {
  id: string;
  nome: string;
  redes: RedeSocial[];
  motivoFechada: string | null;
};

type Linha = {
  id: string;
  campaign_id: string;
  network: RedeSocial;
  post_url: string;
  title: string;
  status: StatusPublicacao;
  rejection_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
  views_verified: number | null;
  metrics_updated_at: string | null;
};

/* ⚠️ DADOS DEMONSTRATIVOS — publicações fictícias do perfil "Editor com dados". */
function publicacoesDemo(): PublicacaoEditor[] {
  const nome = (id: string) => CAMPANHAS_DEMO.find((c) => c.id === id)?.nome ?? "Campanha";
  const base = { viewsVerificadas: null, metricasEm: null };
  return [
    {
      ...base,
      id: "demo-pub-1",
      campanhaId: "c1",
      campanha: nome("c1"),
      rede: "tiktok",
      link: "https://www.tiktok.com/@demo/video/7300000000000000001",
      titulo: "Resposta épica do episódio 2",
      status: "aguardando",
      motivo: null,
      enviadaEm: "2026-11-07T21:10:00-03:00",
      revisadaEm: null,
    },
    {
      ...base,
      id: "demo-pub-2",
      campanhaId: "c1",
      campanha: nome("c1"),
      rede: "instagram",
      link: "https://www.instagram.com/reel/DemoAbc123/",
      titulo: "Virada no final",
      status: "aprovada",
      motivo: null,
      enviadaEm: "2026-11-03T18:00:00-03:00",
      revisadaEm: "2026-11-04T10:30:00-03:00",
    },
    {
      ...base,
      id: "demo-pub-3",
      campanhaId: "c2",
      campanha: nome("c2"),
      rede: "youtube",
      link: "https://www.youtube.com/shorts/demoAbc1234",
      titulo: "Trecho mais comentado #48",
      status: "recusada",
      motivo: "O corte altera o sentido da fala original. Releia as regras da campanha.",
      enviadaEm: "2026-11-02T15:00:00-03:00",
      revisadaEm: "2026-11-02T19:45:00-03:00",
    },
  ];
}

/** Publicações do usuário logado, mais recentes primeiro. */
export async function minhasPublicacoes(): Promise<PublicacaoEditor[]> {
  const user = await requireUser();
  if (user.isDemo) return user.demoPersona === "assinante" ? publicacoesDemo() : [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("submissions")
    .select(
      "id, campaign_id, network, post_url, title, status, rejection_reason, created_at, reviewed_at, views_verified, metrics_updated_at",
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100)
    .returns<Linha[]>();
  if (error || !data) {
    console.warn(`[publicações] erro ao listar · code=${error?.code ?? "?"}`);
    return [];
  }
  const nomes = await nomesDasCampanhas(
    supabase,
    data.map((r) => r.campaign_id),
  );
  return data.map((r) => ({
    id: r.id,
    campanhaId: r.campaign_id,
    campanha: nomes.get(r.campaign_id) ?? "Campanha",
    rede: r.network,
    link: r.post_url,
    titulo: r.title,
    status: r.status,
    motivo: r.rejection_reason,
    enviadaEm: r.created_at,
    revisadaEm: r.reviewed_at,
    viewsVerificadas: r.views_verified === null ? null : Number(r.views_verified),
    metricasEm: r.metrics_updated_at,
  }));
}

/** Campanhas em que o editor participa (ativo), com o motivo se não estiver recebendo envios. */
export async function campanhasParaEnvio(): Promise<CampanhaEnvio[]> {
  const [campanhas, participacoes] = await Promise.all([listarCampanhas(), minhasParticipacoes()]);
  return campanhas
    .filter((c) => participacoes.get(c.id)?.situacao === "ativa")
    .map((c) => ({ id: c.id, nome: c.nome, redes: c.redes, motivoFechada: motivoFechada(c) }));
}
