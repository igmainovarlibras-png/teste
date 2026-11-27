import "server-only";
import { requireAdmin } from "@/lib/auth/session";
import { CAMPANHAS_DEMO, type Rede } from "@/lib/demo/shared";
import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { BUCKET_CAPAS, BUCKET_VIDEOS, UUID_RE } from "./arquivos";
import { COLUNAS_CAMPANHA, assinarUrls, camposDaLinha, campanhaDemo, materiaisDemo, type CampanhaRow } from "./data";

/**
 * Leituras do PAINEL ADMINISTRATIVO.
 * Toda função exige admin no servidor; o banco (RLS) só entrega rascunhos,
 * vídeos e participantes de todas as campanhas para administradores.
 */

export type SituacaoCampanha = "rascunho" | "ativa" | "pausada" | "encerrada";

export type CampanhaAdmin = {
  id: string;
  nome: string;
  descricao: string | null;
  regras: string | null;
  requisitos: string | null;
  redes: Rede[];
  valorCentavos: number;
  viewsPorLote: number;
  metaMinimaViews: number;
  orcamentoTotalCentavos: number;
  orcamentoComprometidoCentavos: number;
  limiteIndividualCentavos: number | null;
  inicio: string;
  fim: string;
  status: SituacaoCampanha;
  capaUrl: string | null;
  temCapa: boolean;
  participantes: number;
  videos: number;
};

export type VideoAdmin = {
  id: string;
  titulo: string;
  tamanhoBytes: number | null;
  url: string | null;
  enviadoEm: string;
};

export type ParticipanteAdmin = {
  userId: string;
  nome: string;
  email: string | null;
  situacao: "ativa" | "removida";
  entrouEm: string;
  ganhoCentavos: number;
  assinaturaAtiva: boolean;
};

/* ---------------------------------------------------------------- */
/* ⚠️ DADOS DEMONSTRATIVOS                                          */
/* ---------------------------------------------------------------- */
const RASCUNHO_DEMO: CampanhaAdmin = {
  id: "c6",
  nome: "Temporada 4 — Lançamento",
  descricao: "Rascunho fictício: ainda não aparece para os editores.",
  regras: null,
  requisitos: null,
  redes: ["tiktok", "instagram"],
  valorCentavos: 1_000,
  viewsPorLote: 10_000,
  metaMinimaViews: 5_000,
  orcamentoTotalCentavos: 2_500_000,
  orcamentoComprometidoCentavos: 0,
  limiteIndividualCentavos: 150_000,
  inicio: "2026-12-01",
  fim: "2027-01-15",
  status: "rascunho",
  capaUrl: null,
  temCapa: false,
  participantes: 0,
  videos: 0,
};

const PARTICIPANTES_DEMO = [47, 31, 22, 9, 3];

function campanhasDemo(): CampanhaAdmin[] {
  return [
    RASCUNHO_DEMO,
    ...CAMPANHAS_DEMO.map((c, i) => ({
      ...campanhaDemo(c.id)!,
      temCapa: false,
      participantes: PARTICIPANTES_DEMO[i] ?? 0,
      videos: materiaisDemo(c.id).length,
    })),
  ];
}

const NOMES_DEMO = ["Editor Demonstração A", "Editor Demonstração B", "Editor Demonstração C"];

/* ---------------------------------------------------------------- */
/* Supabase                                                          */
/* ---------------------------------------------------------------- */
type LinhaAdmin = CampanhaRow & {
  campaign_participants: { count: number }[];
  campaign_videos: { count: number }[];
};

const SELECT_ADMIN = `${COLUNAS_CAMPANHA}, campaign_participants(count), campaign_videos(count)`;

function adminDaLinha(r: LinhaAdmin, capas: Map<string, string>): CampanhaAdmin {
  return {
    ...camposDaLinha(r),
    status: r.status,
    capaUrl: r.cover_path ? (capas.get(r.cover_path) ?? null) : null,
    temCapa: Boolean(r.cover_path),
    participantes: r.campaign_participants?.[0]?.count ?? 0,
    videos: r.campaign_videos?.[0]?.count ?? 0,
  };
}

/** Todas as campanhas, inclusive rascunhos (mais recentes primeiro). */
export async function listarCampanhasAdmin(): Promise<CampanhaAdmin[]> {
  await requireAdmin();
  if (isDemoMode) return campanhasDemo();

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("campaigns")
    .select(SELECT_ADMIN)
    .order("created_at", { ascending: false })
    .returns<LinhaAdmin[]>();
  if (error || !data) {
    console.warn(`[admin/campanhas] erro ao listar · code=${error?.code ?? "?"}`);
    return [];
  }
  const capas = await assinarUrls(supabase, BUCKET_CAPAS, data.map((r) => r.cover_path));
  return data.map((r) => adminDaLinha(r, capas));
}

export async function buscarCampanhaAdmin(id: string): Promise<CampanhaAdmin | null> {
  await requireAdmin();
  if (isDemoMode) return campanhasDemo().find((c) => c.id === id) ?? null;
  if (!UUID_RE.test(id)) return null;

  const supabase = await createClient();
  const { data } = await supabase.from("campaigns").select(SELECT_ADMIN).eq("id", id).maybeSingle<LinhaAdmin>();
  if (!data) return null;
  const capas = await assinarUrls(supabase, BUCKET_CAPAS, [data.cover_path]);
  return adminDaLinha(data, capas);
}

export async function listarVideosAdmin(campanhaId: string): Promise<VideoAdmin[]> {
  await requireAdmin();
  if (isDemoMode) {
    return materiaisDemo(campanhaId).map((titulo, i) => ({
      id: `${campanhaId}-${i}`,
      titulo,
      tamanhoBytes: null,
      url: null,
      enviadoEm: "2026-10-15T10:00:00-03:00",
    }));
  }
  if (!UUID_RE.test(campanhaId)) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("campaign_videos")
    .select("id, title, storage_path, size_bytes, created_at")
    .eq("campaign_id", campanhaId)
    .order("created_at");
  const lista = data ?? [];
  const links = await assinarUrls(supabase, BUCKET_VIDEOS, lista.map((v) => v.storage_path as string));
  return lista.map((v) => ({
    id: v.id as string,
    titulo: v.title as string,
    tamanhoBytes: v.size_bytes === null ? null : Number(v.size_bytes),
    url: links.get(v.storage_path as string) ?? null,
    enviadoEm: v.created_at as string,
  }));
}

export async function listarParticipantesAdmin(campanhaId: string): Promise<ParticipanteAdmin[]> {
  await requireAdmin();
  if (isDemoMode) {
    const total = campanhasDemo().find((c) => c.id === campanhaId)?.participantes ?? 0;
    return NOMES_DEMO.slice(0, Math.min(total, NOMES_DEMO.length)).map((nome, i) => ({
      userId: `${campanhaId}-p${i}`,
      nome,
      email: null,
      situacao: "ativa",
      entrouEm: `2026-10-2${i}T15:00:00-03:00`,
      ganhoCentavos: 0,
      assinaturaAtiva: i !== 2,
    }));
  }
  if (!UUID_RE.test(campanhaId)) return [];

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_participantes_campanha", { p_campaign_id: campanhaId });
  if (error || !data) {
    console.warn(`[admin/participantes] erro · code=${error?.code ?? "?"}`);
    return [];
  }
  return (
    data as {
      user_id: string;
      nome: string;
      email: string | null;
      situacao: ParticipanteAdmin["situacao"];
      entrou_em: string;
      ganho_centavos: number;
      assinatura_ativa: boolean;
    }[]
  ).map((p) => ({
    userId: p.user_id,
    nome: p.nome,
    email: p.email,
    situacao: p.situacao,
    entrouEm: p.entrou_em,
    ganhoCentavos: Number(p.ganho_centavos),
    assinaturaAtiva: p.assinatura_ativa,
  }));
}
