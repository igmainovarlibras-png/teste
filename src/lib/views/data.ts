import "server-only";
import { requireUser } from "@/lib/auth/session";
import { assinarUrls, nomesDasCampanhas } from "@/lib/campaigns/data";
import { CAMPANHAS_DEMO } from "@/lib/demo/shared";
import { createClient } from "@/lib/supabase/server";
import type { RedeSocial } from "@/lib/submissions/links";
import type { StatusPublicacao } from "@/lib/submissions/status";
import { BASE_VAZIA, baseDaLinha, type BasePagavel } from "./base";
import { BUCKET_COMPROVANTES } from "./comprovante";
import { proximoInformeEm, type OrigemMetrica } from "./regras";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Base para pagamento de várias publicações (uma função do banco; o editor só recebe as dele). */
export async function basesDasPublicacoes(supabase: Supabase, ids: string[]): Promise<Map<string, BasePagavel>> {
  const bases = new Map<string, BasePagavel>();
  if (ids.length === 0) return bases;
  const { data, error } = await supabase.rpc("base_pagavel_publicacoes", { p_ids: ids });
  if (error) console.warn(`[visualizações] erro ao ler a base · code=${error.code ?? "?"}`);
  for (const r of (data ?? []) as (Parameters<typeof baseDaLinha>[0] & { publicacao_id: string })[]) {
    bases.set(r.publicacao_id, baseDaLinha(r));
  }
  return bases;
}

/** Uma leitura do histórico (permanente). */
export type Leitura = {
  id: number;
  total: number;
  validas: number;
  origem: OrigemMetrica;
  observacao: string | null;
  em: string;
  /** Link TEMPORÁRIO do print (só o dono e o admin conseguem gerar). */
  comprovanteUrl: string | null;
};

/** Visualizações de uma publicação, como o EDITOR vê (só as dele — o RLS garante). */
export type VisualizacaoEditor = {
  id: string;
  titulo: string;
  campanha: string;
  rede: RedeSocial;
  link: string;
  status: StatusPublicacao;
  informadas: number | null;
  informadasEm: string | null;
  verificadas: number | null;
  verificadasEm: string | null;
  /** Quando poderá informar de novo (null = já pode). */
  proximoInformeEm: string | null;
  historico: Leitura[];
  /** Base de views para pagamento (regra do banco: uma fonte, nunca soma). */
  base: BasePagavel;
};

export const STATUS_COM_VIEWS: StatusPublicacao[] = ["aguardando", "em_analise", "aprovada"];

type LinhaMetrica = {
  id: number;
  submission_id: string;
  views_total: number;
  views_valid: number;
  source: OrigemMetrica;
  note: string | null;
  collected_at: string;
  proof_path: string | null;
};

export function leituraDaLinha(m: LinhaMetrica, links: Map<string, string>): Leitura {
  return {
    id: Number(m.id),
    total: Number(m.views_total),
    validas: Number(m.views_valid),
    origem: m.source,
    observacao: m.note,
    em: m.collected_at,
    comprovanteUrl: m.proof_path ? (links.get(m.proof_path) ?? null) : null,
  };
}

/* ⚠️ DADOS DEMONSTRATIVOS — números fictícios, só para ver a tela. */
function demo(agora: Date): VisualizacaoEditor[] {
  const nome = (id: string) => CAMPANHAS_DEMO.find((c) => c.id === id)?.nome ?? "Campanha";
  return [
    {
      id: "demo-pub-2",
      titulo: "Virada no final",
      campanha: nome("c1"),
      rede: "instagram",
      link: "https://www.instagram.com/reel/DemoAbc123/",
      status: "aprovada",
      informadas: 12_400,
      informadasEm: "2026-11-06T10:00:00-03:00",
      verificadas: 11_800,
      verificadasEm: "2026-11-07T14:20:00-03:00",
      proximoInformeEm: null,
      base: { ...BASE_VAZIA, situacao: "ok", baseViews: 11_800, baseOrigem: "manual", manualViews: 11_800, manualEm: "2026-11-07T14:20:00-03:00" },
      historico: [
        { id: 2, total: 12_100, validas: 11_800, origem: "ajuste_admin", observacao: "Contagem vista no post (demonstração).", em: "2026-11-07T14:20:00-03:00", comprovanteUrl: null },
        { id: 1, total: 12_400, validas: 0, origem: "informado_editor", observacao: null, em: "2026-11-06T10:00:00-03:00", comprovanteUrl: null },
      ],
    },
    {
      id: "demo-pub-1",
      titulo: "Resposta épica do episódio 2",
      campanha: nome("c1"),
      rede: "tiktok",
      link: "https://www.tiktok.com/@demo/video/7300000000000000001",
      status: "aguardando",
      informadas: null,
      informadasEm: null,
      verificadas: null,
      verificadasEm: null,
      proximoInformeEm: proximoInformeEm(null, agora)?.toISOString() ?? null,
      base: BASE_VAZIA,
      historico: [],
    },
  ];
}

/** Publicações que acompanham visualizações (aguardando, em análise ou aprovadas), com o histórico. */
export async function minhasVisualizacoes(): Promise<VisualizacaoEditor[]> {
  const user = await requireUser();
  const agora = new Date();
  if (user.isDemo) return user.demoPersona === "assinante" ? demo(agora) : [];

  const supabase = await createClient();
  const { data: pubs, error } = await supabase
    .from("submissions")
    .select("id, title, network, post_url, status, views_reported, views_reported_at, views_verified, views_verified_at, campaign_id")
    .eq("user_id", user.id)
    .in("status", STATUS_COM_VIEWS)
    .order("created_at", { ascending: false })
    .limit(100)
    .returns<
      {
        id: string;
        title: string;
        network: RedeSocial;
        post_url: string;
        status: StatusPublicacao;
        views_reported: number | null;
        views_reported_at: string | null;
        views_verified: number | null;
        views_verified_at: string | null;
        campaign_id: string;
      }[]
    >();
  if (error || !pubs) {
    console.warn(`[visualizações] erro ao listar · code=${error?.code ?? "?"}`);
    return [];
  }
  if (pubs.length === 0) return [];

  const { data: metricas } = await supabase
    .from("submission_metrics")
    .select("id, submission_id, views_total, views_valid, source, note, collected_at, proof_path")
    .in(
      "submission_id",
      pubs.map((p) => p.id),
    )
    .order("collected_at", { ascending: false })
    .returns<LinhaMetrica[]>();
  const links = await assinarUrls(supabase, BUCKET_COMPROVANTES, (metricas ?? []).map((m) => m.proof_path));

  const porPublicacao = new Map<string, Leitura[]>();
  for (const m of metricas ?? []) {
    const lista = porPublicacao.get(m.submission_id) ?? [];
    lista.push(leituraDaLinha(m, links));
    porPublicacao.set(m.submission_id, lista);
  }

  // Base para pagamento (o banco só devolve as publicações do próprio editor).
  const [bases, nomes] = await Promise.all([
    basesDasPublicacoes(
      supabase,
      pubs.map((p) => p.id),
    ),
    nomesDasCampanhas(
      supabase,
      pubs.map((p) => p.campaign_id),
    ),
  ]);

  return pubs.map((p) => ({
    id: p.id,
    titulo: p.title,
    campanha: nomes.get(p.campaign_id) ?? "Campanha",
    rede: p.network,
    link: p.post_url,
    status: p.status,
    informadas: p.views_reported === null ? null : Number(p.views_reported),
    informadasEm: p.views_reported_at,
    verificadas: p.views_verified === null ? null : Number(p.views_verified),
    verificadasEm: p.views_verified_at,
    proximoInformeEm: proximoInformeEm(p.views_reported_at, agora)?.toISOString() ?? null,
    historico: porPublicacao.get(p.id) ?? [],
    base: bases.get(p.id) ?? BASE_VAZIA,
  }));
}
