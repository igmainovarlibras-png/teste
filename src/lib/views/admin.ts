import "server-only";
import { requireAdmin } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/campaigns/arquivos";
import { CAMPANHAS_DEMO } from "@/lib/demo/shared";
import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { assinarUrls } from "@/lib/campaigns/data";
import type { RedeSocial } from "@/lib/submissions/links";
import { BASE_VAZIA, type BasePagavel, type OrigemBase, type SituacaoBase } from "./base";
import { BUCKET_COMPROVANTES } from "./comprovante";
import { basesDasPublicacoes } from "./data";
import type { OrigemMetrica } from "./regras";
import type { LinhaSerieDia } from "./series";

/**
 * Leituras do painel de VISUALIZAÇÕES (só admin). Lista e resumo vêm de
 * funções do banco que recusam quem não é administrador.
 */

export type FiltroVisualizacoes = "para_conferir" | "divergentes" | "sem_verificacao" | "todas";
export const FILTROS_VISUALIZACOES: { id: FiltroVisualizacoes; label: string }[] = [
  { id: "para_conferir", label: "Para conferir" },
  { id: "divergentes", label: "Divergências" },
  { id: "sem_verificacao", label: "Nunca conferidas" },
  { id: "todas", label: "Todas" },
];

export type VisualizacaoAdmin = {
  id: string;
  titulo: string;
  link: string;
  rede: RedeSocial;
  campanhaId: string;
  campanha: string;
  editorId: string;
  editor: string;
  email: string | null;
  aprovadaEm: string | null;
  informadas: number | null;
  informadasEm: string | null;
  verificadas: number | null;
  verificadasEm: string | null;
  paraConferir: boolean;
  /** Link temporário do print mais recente enviado pelo editor (se houver). */
  ultimoComprovanteUrl: string | null;
  /** Base para pagamento (regra do banco). */
  baseSituacao: SituacaoBase;
  baseViews: number | null;
  baseOrigem: OrigemBase | null;
  diferenca: number | null;
};

export type ResumoVisualizacoes = {
  aprovadas: number;
  semVerificacao: number;
  paraConferir: number;
  viewsVerificadas: number;
  divergentes: number;
  basePagavel: number;
};

export type Resolucao = {
  id: number;
  leituraEscolhida: number;
  origem: OrigemBase;
  views: number;
  justificativa: string;
  resolvidoPor: string | null;
  em: string;
};

export type Integracao = { id: string; rede: RedeSocial; nome: string; situacao: "inativa" | "ativa" | "suspensa"; criadaEm: string };

export type LeituraAdmin = {
  id: number;
  total: number;
  validas: number;
  origem: OrigemMetrica;
  observacao: string | null;
  registradoPor: string | null;
  /** Leituras de API: nome da integração e id da leitura na rede social. */
  integracao: string | null;
  em: string;
  comprovanteUrl: string | null;
};

export const POR_PAGINA_VIEWS = 50;

/* ⚠️ DADOS DEMONSTRATIVOS — números fictícios. */
function demo(): VisualizacaoAdmin[] {
  const nome = (id: string) => CAMPANHAS_DEMO.find((c) => c.id === id)?.nome ?? "Campanha";
  return [
    {
      id: "demo-pub-5",
      titulo: "Bordão no estilo anime",
      link: "https://www.tiktok.com/@demo/video/7300000000000000005",
      rede: "tiktok",
      campanhaId: "c3",
      campanha: nome("c3"),
      editorId: "demo-editor-d",
      editor: "Editor Demonstração D",
      email: null,
      aprovadaEm: "2026-11-08T11:00:00-03:00",
      informadas: 30_200,
      informadasEm: "2026-11-08T20:00:00-03:00",
      verificadas: null,
      verificadasEm: null,
      paraConferir: true,
      ultimoComprovanteUrl: null,
      baseSituacao: "sem_dados",
      baseViews: null,
      baseOrigem: null,
      diferenca: null,
    },
    {
      id: "demo-pub-2",
      titulo: "Virada no final",
      link: "https://www.instagram.com/reel/DemoAbc123/",
      rede: "instagram",
      campanhaId: "c1",
      campanha: nome("c1"),
      editorId: "demo-assinante",
      editor: "Editor Exemplo",
      email: null,
      aprovadaEm: "2026-11-04T10:30:00-03:00",
      informadas: 12_400,
      informadasEm: "2026-11-06T10:00:00-03:00",
      verificadas: 11_800,
      verificadasEm: "2026-11-07T14:20:00-03:00",
      paraConferir: false,
      ultimoComprovanteUrl: null,
      baseSituacao: "ok",
      baseViews: 11_800,
      baseOrigem: "manual",
      diferenca: null,
    },
  ];
}

type Linha = {
  id: string;
  titulo: string;
  link: string;
  rede: RedeSocial;
  campanha_id: string;
  campanha: string;
  editor_id: string;
  editor: string;
  email: string | null;
  aprovada_em: string | null;
  views_informadas: number | null;
  informadas_em: string | null;
  views_verificadas: number | null;
  verificadas_em: string | null;
  para_conferir: boolean;
  base_situacao: SituacaoBase;
  base_views: number | null;
  base_origem: OrigemBase | null;
  diferenca: number | string | null;
  total: number;
};

const num = (v: number | string | null) => (v === null ? null : Number(v));

export async function listarVisualizacoesAdmin(
  filtros: { campanha?: string; editor?: string; rede?: RedeSocial; filtro: FiltroVisualizacoes },
  pagina = 1,
): Promise<{ itens: VisualizacaoAdmin[]; total: number }> {
  await requireAdmin();
  if (isDemoMode) {
    const itens = demo().filter(
      (v) =>
        (filtros.filtro === "todas" ||
          (filtros.filtro === "para_conferir" && v.paraConferir) ||
          (filtros.filtro === "divergentes" && v.baseSituacao === "divergente") ||
          (filtros.filtro === "sem_verificacao" && v.verificadas === null)) &&
        (!filtros.campanha || v.campanhaId === filtros.campanha) &&
        (!filtros.editor || v.editorId === filtros.editor) &&
        (!filtros.rede || v.rede === filtros.rede),
    );
    return { itens, total: itens.length };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_listar_visualizacoes", {
    p_campanha: filtros.campanha && UUID_RE.test(filtros.campanha) ? filtros.campanha : null,
    p_editor: filtros.editor && UUID_RE.test(filtros.editor) ? filtros.editor : null,
    p_rede: filtros.rede ?? null,
    p_filtro: filtros.filtro,
    p_limite: POR_PAGINA_VIEWS,
    p_deslocamento: (Math.max(1, pagina) - 1) * POR_PAGINA_VIEWS,
  });
  if (error || !data) {
    console.warn(`[admin/visualizações] erro ao listar · code=${error?.code ?? "?"}`);
    return { itens: [], total: 0 };
  }
  const linhas = data as Linha[];

  // Print mais recente de cada publicação (link temporário; o admin pode ler o bucket).
  const ultimoPrint = new Map<string, string>();
  if (linhas.length > 0) {
    const { data: prints } = await supabase
      .from("submission_metrics")
      .select("submission_id, proof_path")
      .in(
        "submission_id",
        linhas.map((r) => r.id),
      )
      .not("proof_path", "is", null)
      .order("collected_at", { ascending: false });
    for (const p of prints ?? []) {
      if (!ultimoPrint.has(p.submission_id as string)) ultimoPrint.set(p.submission_id as string, p.proof_path as string);
    }
  }
  const links = await assinarUrls(supabase, BUCKET_COMPROVANTES, [...ultimoPrint.values()]);

  return {
    total: Number(linhas[0]?.total ?? 0),
    itens: linhas.map((r) => ({
      ultimoComprovanteUrl: links.get(ultimoPrint.get(r.id) ?? "") ?? null,
      id: r.id,
      titulo: r.titulo,
      link: r.link,
      rede: r.rede,
      campanhaId: r.campanha_id,
      campanha: r.campanha,
      editorId: r.editor_id,
      editor: r.editor,
      email: r.email,
      aprovadaEm: r.aprovada_em,
      informadas: num(r.views_informadas),
      informadasEm: r.informadas_em,
      verificadas: num(r.views_verificadas),
      verificadasEm: r.verificadas_em,
      paraConferir: r.para_conferir,
      baseSituacao: r.base_situacao,
      baseViews: num(r.base_views),
      baseOrigem: r.base_origem,
      diferenca: num(r.diferenca),
    })),
  };
}

export async function resumoVisualizacoes(): Promise<ResumoVisualizacoes> {
  await requireAdmin();
  if (isDemoMode) {
    const d = demo();
    return {
      aprovadas: d.length,
      semVerificacao: d.filter((v) => v.verificadas === null).length,
      paraConferir: d.filter((v) => v.paraConferir).length,
      viewsVerificadas: d.reduce((s, v) => s + (v.verificadas ?? 0), 0),
      divergentes: d.filter((v) => v.baseSituacao === "divergente").length,
      basePagavel: d.reduce((s, v) => s + (v.baseViews ?? 0), 0),
    };
  }
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_resumo_visualizacoes").maybeSingle<{
    aprovadas: number;
    sem_verificacao: number;
    para_conferir: number;
    views_verificadas: number;
    divergentes: number;
    base_pagavel: number;
  }>();
  return {
    aprovadas: Number(data?.aprovadas ?? 0),
    semVerificacao: Number(data?.sem_verificacao ?? 0),
    paraConferir: Number(data?.para_conferir ?? 0),
    viewsVerificadas: Number(data?.views_verificadas ?? 0),
    divergentes: Number(data?.divergentes ?? 0),
    basePagavel: Number(data?.base_pagavel ?? 0),
  };
}

/** Base para pagamento de UMA publicação. */
export async function basePublicacaoAdmin(publicacaoId: string): Promise<BasePagavel> {
  await requireAdmin();
  if (isDemoMode) {
    return publicacaoId === "demo-pub-2"
      ? { ...BASE_VAZIA, situacao: "ok", baseViews: 11_800, baseOrigem: "manual", manualViews: 11_800, manualEm: "2026-11-07T14:20:00-03:00" }
      : BASE_VAZIA;
  }
  if (!UUID_RE.test(publicacaoId)) return BASE_VAZIA;
  const supabase = await createClient();
  return (await basesDasPublicacoes(supabase, [publicacaoId])).get(publicacaoId) ?? BASE_VAZIA;
}

/** Decisões já tomadas sobre divergências desta publicação (histórico permanente). */
export async function resolucoesPublicacao(publicacaoId: string): Promise<Resolucao[]> {
  await requireAdmin();
  if (isDemoMode || !UUID_RE.test(publicacaoId)) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("metric_resolutions")
    .select("id, chosen_metric_id, justification, resolved_by, resolved_at, submission_metrics!metric_resolutions_chosen_metric_id_fkey(views_valid, source)")
    .eq("submission_id", publicacaoId)
    .order("id", { ascending: false });
  const linhas = (data ?? []) as unknown as {
    id: number;
    chosen_metric_id: number;
    justification: string;
    resolved_by: string;
    resolved_at: string;
    submission_metrics: { views_valid: number; source: string } | null;
  }[];
  const ids = [...new Set(linhas.map((r) => r.resolved_by))];
  const nomes = new Map<string, string>();
  if (ids.length > 0) {
    const { data: perfis } = await supabase.from("profiles").select("id, full_name").in("id", ids);
    for (const p of perfis ?? []) nomes.set(p.id as string, p.full_name as string);
  }
  return linhas.map((r) => ({
    id: Number(r.id),
    leituraEscolhida: Number(r.chosen_metric_id),
    origem: r.submission_metrics?.source === "ajuste_admin" ? "manual" : "api",
    views: Number(r.submission_metrics?.views_valid ?? 0),
    justificativa: r.justification,
    resolvidoPor: nomes.get(r.resolved_by) ?? null,
    em: r.resolved_at,
  }));
}

/** Integrações oficiais cadastradas (nenhuma é criada pelo app ainda). */
export async function listarIntegracoes(): Promise<Integracao[]> {
  await requireAdmin();
  if (isDemoMode) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("metric_integrations")
    .select("id, network, name, status, created_at")
    .order("created_at");
  return (data ?? []).map((i) => ({
    id: i.id as string,
    rede: i.network as RedeSocial,
    nome: i.name as string,
    situacao: i.status as Integracao["situacao"],
    criadaEm: i.created_at as string,
  }));
}

/** Histórico completo de leituras de uma publicação (mais recente primeiro). */
export async function historicoVisualizacoes(publicacaoId: string): Promise<LeituraAdmin[]> {
  await requireAdmin();
  if (isDemoMode) {
    return publicacaoId === "demo-pub-2"
      ? [
          { id: 2, total: 12_100, validas: 11_800, origem: "ajuste_admin", observacao: "Contagem vista no post (demonstração).", registradoPor: "Admin Demonstração", integracao: null, em: "2026-11-07T14:20:00-03:00", comprovanteUrl: null },
          { id: 1, total: 12_400, validas: 0, origem: "informado_editor", observacao: null, registradoPor: "Editor Exemplo", integracao: null, em: "2026-11-06T10:00:00-03:00", comprovanteUrl: null },
        ]
      : [];
  }
  if (!UUID_RE.test(publicacaoId)) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("submission_metrics")
    .select("id, views_total, views_valid, source, note, recorded_by, collected_at, proof_path, external_reading_id, metric_integrations(name)")
    .eq("submission_id", publicacaoId)
    .order("collected_at", { ascending: false });
  const linhas = (data ?? []) as unknown as {
    id: number;
    views_total: number;
    views_valid: number;
    source: OrigemMetrica;
    note: string | null;
    recorded_by: string | null;
    collected_at: string;
    proof_path: string | null;
    external_reading_id: string | null;
    metric_integrations: { name: string } | null;
  }[];
  const ids = [...new Set(linhas.map((m) => m.recorded_by).filter((x): x is string => Boolean(x)))];
  const nomes = new Map<string, string>();
  if (ids.length > 0) {
    const { data: perfis } = await supabase.from("profiles").select("id, full_name").in("id", ids);
    for (const p of perfis ?? []) nomes.set(p.id as string, p.full_name as string);
  }
  const links = await assinarUrls(supabase, BUCKET_COMPROVANTES, linhas.map((m) => m.proof_path));
  return linhas.map((m) => ({
    id: Number(m.id),
    total: Number(m.views_total),
    validas: Number(m.views_valid),
    origem: m.source,
    observacao: m.note ?? null,
    registradoPor: m.recorded_by ? (nomes.get(m.recorded_by) ?? null) : null,
    integracao: m.external_reading_id
      ? `${m.metric_integrations?.name ?? "integração"} · leitura ${m.external_reading_id}`
      : null,
    em: m.collected_at,
    comprovanteUrl: m.proof_path ? (links.get(m.proof_path) ?? null) : null,
  }));
}

/* ---------------------------------------------------------------- */
/* Gráficos do admin                                                 */
/* ---------------------------------------------------------------- */

export type FiltrosGrafico = { inicio: string; fim: string; campanha?: string; editor?: string; rede?: RedeSocial };

/**
 * Série diária de views VERIFICADAS por campanha (dados reais do banco).
 * No modo demonstração NÃO há gráfico: os gráficos só usam dados reais.
 */
export async function serieVisualizacoesAdmin(f: FiltrosGrafico): Promise<LinhaSerieDia[]> {
  await requireAdmin();
  if (isDemoMode) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_serie_visualizacoes", {
    p_inicio: f.inicio,
    p_fim: f.fim,
    p_campanha: f.campanha && UUID_RE.test(f.campanha) ? f.campanha : null,
    p_editor: f.editor && UUID_RE.test(f.editor) ? f.editor : null,
    p_rede: f.rede ?? null,
  });
  if (error || !data) {
    console.warn(`[admin/gráficos] erro na série · code=${error?.code ?? "?"}`);
    return [];
  }
  return (
    data as { dia: string; campanha_id: string; campanha: string; views_verificadas: number; publicacoes: number }[]
  ).map((r) => ({
    dia: String(r.dia).slice(0, 10),
    campanhaId: r.campanha_id,
    campanha: r.campanha,
    views: Number(r.views_verificadas),
    publicacoes: Number(r.publicacoes),
  }));
}
