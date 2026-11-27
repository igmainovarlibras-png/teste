import "server-only";
import { requireAdmin } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/campaigns/arquivos";
import { CAMPANHAS_DEMO } from "@/lib/demo/shared";
import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { RedeSocial } from "./links";
import { STATUS_PUBLICACAO_LISTA, type StatusPublicacao } from "./status";

/**
 * Leituras do painel "Validar publicações" (só admin).
 * A lista vem de uma função do banco que recusa quem não é administrador
 * e traz o e-mail do editor (do login).
 */

export type PublicacaoAdmin = {
  id: string;
  campanhaId: string;
  campanha: string;
  editorId: string;
  editor: string;
  email: string | null;
  rede: RedeSocial;
  link: string;
  titulo: string;
  status: StatusPublicacao;
  motivo: string | null;
  enviadaEm: string;
  revisadaEm: string | null;
  revisadaPor: string | null;
  viewsVerificadas: number | null;
  metricasEm: string | null;
};

export type FiltrosPublicacao = {
  campanha?: string;
  editor?: string;
  rede?: RedeSocial;
  status?: StatusPublicacao;
};

export type EventoHistorico = {
  id: number;
  de: StatusPublicacao | null;
  para: StatusPublicacao;
  motivo: string | null;
  por: string | null;
  em: string;
};

export const POR_PAGINA = 50;

type Linha = {
  id: string;
  campanha_id: string;
  campanha: string;
  editor_id: string;
  editor: string;
  email: string | null;
  rede: RedeSocial;
  link: string;
  titulo: string;
  situacao: StatusPublicacao;
  motivo: string | null;
  enviada_em: string;
  revisada_em: string | null;
  revisada_por: string | null;
  views_verificadas: number | null;
  metricas_em: string | null;
  total: number;
};

function daLinha(r: Linha): PublicacaoAdmin {
  return {
    id: r.id,
    campanhaId: r.campanha_id,
    campanha: r.campanha,
    editorId: r.editor_id,
    editor: r.editor,
    email: r.email,
    rede: r.rede,
    link: r.link,
    titulo: r.titulo,
    status: r.situacao,
    motivo: r.motivo,
    enviadaEm: r.enviada_em,
    revisadaEm: r.revisada_em,
    revisadaPor: r.revisada_por,
    viewsVerificadas: r.views_verificadas === null ? null : Number(r.views_verificadas),
    metricasEm: r.metricas_em,
  };
}

/* ---------------------------------------------------------------- */
/* ⚠️ DADOS DEMONSTRATIVOS                                          */
/* ---------------------------------------------------------------- */
function demo(): PublicacaoAdmin[] {
  const nome = (id: string) => CAMPANHAS_DEMO.find((c) => c.id === id)?.nome ?? "Campanha";
  const base = { viewsVerificadas: null, metricasEm: null, email: null };
  return [
    {
      ...base,
      id: "demo-pub-1",
      campanhaId: "c1",
      campanha: nome("c1"),
      editorId: "demo-assinante",
      editor: "Editor Exemplo",
      rede: "tiktok",
      link: "https://www.tiktok.com/@demo/video/7300000000000000001",
      titulo: "Resposta épica do episódio 2",
      status: "aguardando",
      motivo: null,
      enviadaEm: "2026-11-07T21:10:00-03:00",
      revisadaEm: null,
      revisadaPor: null,
    },
    {
      ...base,
      id: "demo-pub-4",
      campanhaId: "c2",
      campanha: nome("c2"),
      editorId: "demo-editor-d",
      editor: "Editor Demonstração D",
      rede: "youtube",
      link: "https://www.youtube.com/shorts/demoXyz5678",
      titulo: "Podcast #48 — a pergunta polêmica",
      status: "em_analise",
      motivo: null,
      enviadaEm: "2026-11-07T16:40:00-03:00",
      revisadaEm: "2026-11-08T09:05:00-03:00",
      revisadaPor: "Admin Demonstração",
    },
    {
      ...base,
      id: "demo-pub-2",
      campanhaId: "c1",
      campanha: nome("c1"),
      editorId: "demo-assinante",
      editor: "Editor Exemplo",
      rede: "instagram",
      link: "https://www.instagram.com/reel/DemoAbc123/",
      titulo: "Virada no final",
      status: "aprovada",
      motivo: null,
      enviadaEm: "2026-11-03T18:00:00-03:00",
      revisadaEm: "2026-11-04T10:30:00-03:00",
      revisadaPor: "Admin Demonstração",
    },
    {
      ...base,
      id: "demo-pub-3",
      campanhaId: "c2",
      campanha: nome("c2"),
      editorId: "demo-assinante",
      editor: "Editor Exemplo",
      rede: "youtube",
      link: "https://www.youtube.com/shorts/demoAbc1234",
      titulo: "Trecho mais comentado #48",
      status: "recusada",
      motivo: "O corte altera o sentido da fala original. Releia as regras da campanha.",
      enviadaEm: "2026-11-02T15:00:00-03:00",
      revisadaEm: "2026-11-02T19:45:00-03:00",
      revisadaPor: "Admin Demonstração",
    },
  ];
}

function filtrarDemo(lista: PublicacaoAdmin[], f: FiltrosPublicacao) {
  return lista.filter(
    (p) =>
      (!f.campanha || p.campanhaId === f.campanha) &&
      (!f.editor || p.editorId === f.editor) &&
      (!f.rede || p.rede === f.rede) &&
      (!f.status || p.status === f.status),
  );
}

/* ---------------------------------------------------------------- */
/* API usada pelas telas                                             */
/* ---------------------------------------------------------------- */

/** Lista filtrada (pendentes primeiro, depois as mais recentes). */
export async function listarPublicacoesAdmin(
  filtros: FiltrosPublicacao,
  pagina = 1,
): Promise<{ itens: PublicacaoAdmin[]; total: number }> {
  await requireAdmin();
  if (isDemoMode) {
    const itens = filtrarDemo(demo(), filtros);
    return { itens, total: itens.length };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_listar_publicacoes", {
    p_campanha: filtros.campanha && UUID_RE.test(filtros.campanha) ? filtros.campanha : null,
    p_editor: filtros.editor && UUID_RE.test(filtros.editor) ? filtros.editor : null,
    p_rede: filtros.rede ?? null,
    p_status: filtros.status ?? null,
    p_limite: POR_PAGINA,
    p_deslocamento: (Math.max(1, pagina) - 1) * POR_PAGINA,
  });
  if (error || !data) {
    console.warn(`[admin/validação] erro ao listar · code=${error?.code ?? "?"}`);
    return { itens: [], total: 0 };
  }
  const linhas = data as Linha[];
  return { itens: linhas.map(daLinha), total: Number(linhas[0]?.total ?? 0) };
}

/** Quantas publicações há em cada situação. */
export async function contarPublicacoes(): Promise<Record<StatusPublicacao, number>> {
  await requireAdmin();
  const zero = Object.fromEntries(STATUS_PUBLICACAO_LISTA.map((s) => [s, 0])) as Record<StatusPublicacao, number>;
  if (isDemoMode) {
    for (const p of demo()) zero[p.status] += 1;
    return zero;
  }
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_contar_publicacoes");
  for (const r of (data ?? []) as { situacao: StatusPublicacao; total: number }[]) zero[r.situacao] = Number(r.total);
  return zero;
}

/** Uma publicação com o histórico completo de mudanças de situação. */
export async function buscarPublicacaoAdmin(
  id: string,
): Promise<{ publicacao: PublicacaoAdmin; historico: EventoHistorico[] } | null> {
  await requireAdmin();
  if (isDemoMode) {
    const publicacao = demo().find((p) => p.id === id);
    if (!publicacao) return null;
    const historico: EventoHistorico[] = [
      { id: 1, de: null, para: "aguardando", motivo: null, por: publicacao.editor, em: publicacao.enviadaEm },
    ];
    if (publicacao.status !== "aguardando" && publicacao.revisadaEm) {
      historico.push({ id: 2, de: "aguardando", para: publicacao.status, motivo: publicacao.motivo, por: publicacao.revisadaPor, em: publicacao.revisadaEm });
    }
    return { publicacao, historico };
  }
  if (!UUID_RE.test(id)) return null;

  const supabase = await createClient();
  const { data: s } = await supabase
    .from("submissions")
    .select("id, campaign_id, user_id, network, post_url, title, status, rejection_reason, created_at, reviewed_at, reviewed_by, views_verified, metrics_updated_at")
    .eq("id", id)
    .maybeSingle<{
      id: string;
      campaign_id: string;
      user_id: string;
      network: RedeSocial;
      post_url: string;
      title: string;
      status: StatusPublicacao;
      rejection_reason: string | null;
      created_at: string;
      reviewed_at: string | null;
      reviewed_by: string | null;
      views_verified: number | null;
      metrics_updated_at: string | null;
    }>();
  if (!s) return null;

  const { data: eventos } = await supabase
    .from("submission_status_history")
    .select("id, from_status, to_status, reason, changed_by, changed_at")
    .eq("submission_id", id)
    .order("id");

  // Nomes de quem aparece (editor, revisor, autores do histórico) e e-mail do editor.
  const ids = [
    ...new Set(
      [s.user_id, s.reviewed_by, ...(eventos ?? []).map((e) => e.changed_by as string | null)].filter(
        (x): x is string => Boolean(x),
      ),
    ),
  ];
  const [{ data: perfis }, { data: contato }, { data: campanha }] = await Promise.all([
    supabase.from("profiles").select("id, full_name").in("id", ids),
    supabase.rpc("admin_listar_assinantes", { p_user_id: s.user_id }),
    // submissions não tem ligação direta com campaigns no banco: busca o nome à parte.
    supabase.from("campaigns").select("name").eq("id", s.campaign_id).maybeSingle<{ name: string }>(),
  ]);
  const nomes = new Map((perfis ?? []).map((p) => [p.id as string, p.full_name as string]));

  return {
    publicacao: {
      id: s.id,
      campanhaId: s.campaign_id,
      campanha: campanha?.name ?? "Campanha",
      editorId: s.user_id,
      editor: nomes.get(s.user_id) ?? "Editor",
      email: ((contato as { email: string | null }[] | null)?.[0]?.email ?? null),
      rede: s.network,
      link: s.post_url,
      titulo: s.title,
      status: s.status,
      motivo: s.rejection_reason,
      enviadaEm: s.created_at,
      revisadaEm: s.reviewed_at,
      revisadaPor: s.reviewed_by ? (nomes.get(s.reviewed_by) ?? null) : null,
      viewsVerificadas: s.views_verified === null ? null : Number(s.views_verified),
      metricasEm: s.metrics_updated_at,
    },
    historico: (eventos ?? []).map((e) => ({
      id: Number(e.id),
      de: (e.from_status as StatusPublicacao | null) ?? null,
      para: e.to_status as StatusPublicacao,
      motivo: (e.reason as string | null) ?? null,
      por: e.changed_by ? (nomes.get(e.changed_by as string) ?? null) : null,
      em: e.changed_at as string,
    })),
  };
}
