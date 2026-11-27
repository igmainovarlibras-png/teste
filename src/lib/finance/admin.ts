import "server-only";
import { requireAdmin } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/campaigns/arquivos";
import { assinarUrls } from "@/lib/campaigns/data";
import { CAMPANHAS_DEMO } from "@/lib/demo/shared";
import { isDemoMode } from "@/lib/env";
import type { RedeSocial } from "@/lib/submissions/links";
import { createClient } from "@/lib/supabase/server";
import { BUCKET_COMPROVANTES_SAQUE } from "./comprovante";
import type { SituacaoGanho, SituacaoSaque } from "./regras";

/**
 * DINHEIRO — LEITURAS DO ADMIN. Tudo sai das funções do banco (que conferem
 * de novo se é admin). No modo demonstração: poucos exemplos fictícios.
 */

export type ResumoFinanceiro = {
  pendentes: number;
  pendentesQtd: number;
  aprovados: number;
  saldoEditores: number;
  saquesAbertos: number;
  saquesAbertosQtd: number;
  sacado: number;
  alertasViews: number;
};

export type LinhaPrevia = {
  publicacaoId: string;
  titulo: string;
  rede: RedeSocial;
  campanhaId: string;
  campanha: string;
  editorId: string;
  editor: string;
  motivo: string;
  baseViews: number | null;
  pagoAte: number;
  viewsAte: number | null;
  valor: number;
  limitadoPor: string | null;
};

export type GanhoAdmin = {
  id: string;
  campanha: string;
  editorId: string;
  editor: string;
  publicacaoId: string;
  titulo: string;
  rede: RedeSocial;
  viewsDe: number;
  viewsAte: number;
  valor: number;
  situacao: SituacaoGanho;
  limitadoPor: string | null;
  criadoEm: string;
  aprovadoEm: string | null;
  aprovadoPor: string | null;
  motivoCancelamento: string | null;
};

export type SaqueAdmin = {
  id: string;
  editorId: string;
  editor: string;
  email: string | null;
  valor: number;
  tipoChave: string;
  chave: string;
  situacao: SituacaoSaque;
  pedidoEm: string;
  pagoEm: string | null;
  referencia: string | null;
  comprovanteUrl: string | null;
  motivo: string | null;
  analisadoPor: string | null;
  analisadoEm: string | null;
};

export type CampanhaFinanceira = {
  id: string;
  nome: string;
  situacao: string;
  orcamento: number;
  comprometido: number;
  pendente: number;
  aprovado: number;
  disponivel: number;
  editores: number;
  publicacoes: number;
  encerradaEm: string | null;
};

export const POR_PAGINA_FINANCEIRO = 100;
const n = (v: number | string | null) => (v === null ? null : Number(v));

/* ⚠️ DADOS DEMONSTRATIVOS — fictícios, só para ver as telas. */
const nomeDemo = (id: string) => CAMPANHAS_DEMO.find((c) => c.id === id)?.nome ?? "Campanha";
const GANHOS_DEMO: GanhoAdmin[] = [
  {
    id: "demo-g2",
    campanha: nomeDemo("c1"),
    editorId: "demo-assinante",
    editor: "Editor Exemplo",
    publicacaoId: "demo-pub-2",
    titulo: "Virada no final",
    rede: "instagram",
    viewsDe: 0,
    viewsAte: 11_800,
    valor: 1_180,
    situacao: "pendente",
    limitadoPor: null,
    criadoEm: "2026-11-08T09:00:00-03:00",
    aprovadoEm: null,
    aprovadoPor: null,
    motivoCancelamento: null,
  },
];
const SAQUES_DEMO: SaqueAdmin[] = [
  {
    id: "demo-s2",
    editorId: "demo-editor-d",
    editor: "Editor Demonstração D",
    email: null,
    valor: 4_500,
    tipoChave: "cpf",
    chave: "52998224725",
    situacao: "solicitado",
    pedidoEm: "2026-11-09T08:30:00-03:00",
    pagoEm: null,
    referencia: null,
    comprovanteUrl: null,
    motivo: null,
    analisadoPor: null,
    analisadoEm: null,
  },
];

export async function resumoFinanceiro(): Promise<ResumoFinanceiro> {
  await requireAdmin();
  if (isDemoMode) {
    return {
      pendentes: 1_180,
      pendentesQtd: 1,
      aprovados: 5_200,
      saldoEditores: 3_200,
      saquesAbertos: 4_500,
      saquesAbertosQtd: 1,
      sacado: 2_000,
      alertasViews: 0,
    };
  }
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_resumo_financeiro").maybeSingle<Record<string, number>>();
  return {
    pendentes: Number(data?.pendentes_cents ?? 0),
    pendentesQtd: Number(data?.pendentes_qtd ?? 0),
    aprovados: Number(data?.aprovados_cents ?? 0),
    saldoEditores: Number(data?.saldo_disponivel_cents ?? 0),
    saquesAbertos: Number(data?.saques_abertos_cents ?? 0),
    saquesAbertosQtd: Number(data?.saques_abertos_qtd ?? 0),
    sacado: Number(data?.sacado_cents ?? 0),
    alertasViews: Number(data?.alertas_views ?? 0),
  };
}

/** Prévia: o que cada publicação aprovada tem a receber agora (e por que não, quando não tem). */
export async function previaGanhos(campanha?: string): Promise<LinhaPrevia[]> {
  await requireAdmin();
  if (isDemoMode) {
    return [
      {
        publicacaoId: "demo-pub-5",
        titulo: "Bordão no estilo anime",
        rede: "tiktok",
        campanhaId: "c3",
        campanha: nomeDemo("c3"),
        editorId: "demo-editor-d",
        editor: "Editor Demonstração D",
        motivo: "sem_conferencia",
        baseViews: null,
        pagoAte: 0,
        viewsAte: null,
        valor: 0,
        limitadoPor: null,
      },
    ];
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_previa_ganhos", {
    p_campanha: campanha && UUID_RE.test(campanha) ? campanha : null,
  });
  if (error) console.warn(`[admin/ganhos] prévia · code=${error.code ?? "?"}`);
  return (
    (data ?? []) as {
      publicacao_id: string;
      titulo: string;
      rede: RedeSocial;
      campanha_id: string;
      campanha: string;
      editor_id: string;
      editor: string;
      motivo: string;
      base_views: number | null;
      pago_ate: number;
      views_ate: number | null;
      valor_cents: number;
      limitado_por: string | null;
    }[]
  ).map((r) => ({
    publicacaoId: r.publicacao_id,
    titulo: r.titulo,
    rede: r.rede,
    campanhaId: r.campanha_id,
    campanha: r.campanha,
    editorId: r.editor_id,
    editor: r.editor,
    motivo: r.motivo,
    baseViews: n(r.base_views),
    pagoAte: Number(r.pago_ate),
    viewsAte: n(r.views_ate),
    valor: Number(r.valor_cents),
    limitadoPor: r.limitado_por,
  }));
}

export async function listarGanhosAdmin(
  filtros: { situacao: SituacaoGanho; campanha?: string; editor?: string },
  pagina = 1,
): Promise<{ itens: GanhoAdmin[]; total: number }> {
  await requireAdmin();
  if (isDemoMode) {
    const itens = GANHOS_DEMO.filter((g) => g.situacao === filtros.situacao);
    return { itens, total: itens.length };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_listar_ganhos", {
    p_status: filtros.situacao,
    p_campanha: filtros.campanha && UUID_RE.test(filtros.campanha) ? filtros.campanha : null,
    p_editor: filtros.editor && UUID_RE.test(filtros.editor) ? filtros.editor : null,
    p_limite: POR_PAGINA_FINANCEIRO,
    p_deslocamento: (Math.max(1, pagina) - 1) * POR_PAGINA_FINANCEIRO,
  });
  if (error) console.warn(`[admin/ganhos] listar · code=${error.code ?? "?"}`);
  const linhas = (data ?? []) as {
    id: string;
    campanha: string;
    editor_id: string;
    editor: string;
    publicacao_id: string;
    titulo: string;
    rede: RedeSocial;
    views_de: number;
    views_ate: number;
    valor: number;
    situacao: SituacaoGanho;
    limitado_por: string | null;
    criado_em: string;
    aprovado_em: string | null;
    aprovado_por: string | null;
    motivo_cancelamento: string | null;
    total: number;
  }[];
  return {
    total: Number(linhas[0]?.total ?? 0),
    itens: linhas.map((g) => ({
      id: g.id,
      campanha: g.campanha,
      editorId: g.editor_id,
      editor: g.editor,
      publicacaoId: g.publicacao_id,
      titulo: g.titulo,
      rede: g.rede,
      viewsDe: Number(g.views_de),
      viewsAte: Number(g.views_ate),
      valor: Number(g.valor),
      situacao: g.situacao,
      limitadoPor: g.limitado_por,
      criadoEm: g.criado_em,
      aprovadoEm: g.aprovado_em,
      aprovadoPor: g.aprovado_por,
      motivoCancelamento: g.motivo_cancelamento,
    })),
  };
}

/** situacao null = em aberto (aguardando pagamento). */
export async function listarSaquesAdmin(
  situacao: SituacaoSaque | null,
  pagina = 1,
): Promise<{ itens: SaqueAdmin[]; total: number }> {
  await requireAdmin();
  if (isDemoMode) {
    const itens = SAQUES_DEMO.filter((s) => (situacao === null ? s.situacao === "solicitado" : s.situacao === situacao));
    return { itens, total: itens.length };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_listar_saques", {
    p_status: situacao,
    p_limite: POR_PAGINA_FINANCEIRO,
    p_deslocamento: (Math.max(1, pagina) - 1) * POR_PAGINA_FINANCEIRO,
  });
  if (error) console.warn(`[admin/saques] listar · code=${error.code ?? "?"}`);
  const linhas = (data ?? []) as {
    id: string;
    editor_id: string;
    editor: string;
    email: string | null;
    valor: number;
    tipo_chave: string;
    chave: string;
    situacao: SituacaoSaque;
    pedido_em: string;
    pago_em: string | null;
    referencia: string | null;
    comprovante: string | null;
    motivo: string | null;
    analisado_por: string | null;
    analisado_em: string | null;
    total: number;
  }[];
  const links = await assinarUrls(supabase, BUCKET_COMPROVANTES_SAQUE, linhas.map((s) => s.comprovante));
  return {
    total: Number(linhas[0]?.total ?? 0),
    itens: linhas.map((s) => ({
      id: s.id,
      editorId: s.editor_id,
      editor: s.editor,
      email: s.email,
      valor: Number(s.valor),
      tipoChave: s.tipo_chave,
      chave: s.chave,
      situacao: s.situacao,
      pedidoEm: s.pedido_em,
      pagoEm: s.pago_em,
      referencia: s.referencia,
      comprovanteUrl: s.comprovante ? (links.get(s.comprovante) ?? null) : null,
      motivo: s.motivo,
      analisadoPor: s.analisado_por,
      analisadoEm: s.analisado_em,
    })),
  };
}

export async function relatorioCampanhas(): Promise<CampanhaFinanceira[]> {
  await requireAdmin();
  if (isDemoMode) {
    return [
      {
        id: "c1",
        nome: nomeDemo("c1"),
        situacao: "ativa",
        orcamento: 500_000,
        comprometido: 6_380,
        pendente: 1_180,
        aprovado: 5_200,
        disponivel: 493_620,
        editores: 1,
        publicacoes: 2,
        encerradaEm: null,
      },
    ];
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_relatorio_campanhas");
  if (error) console.warn(`[admin/relatórios] campanhas · code=${error.code ?? "?"}`);
  return (
    (data ?? []) as {
      campanha_id: string;
      campanha: string;
      situacao: string;
      orcamento: number;
      comprometido: number;
      pendente: number;
      aprovado: number;
      disponivel: number;
      editores: number;
      publicacoes: number;
      encerrada_em: string | null;
    }[]
  ).map((c) => ({
    id: c.campanha_id,
    nome: c.campanha,
    situacao: c.situacao,
    orcamento: Number(c.orcamento),
    comprometido: Number(c.comprometido),
    pendente: Number(c.pendente),
    aprovado: Number(c.aprovado),
    disponivel: Number(c.disponivel),
    editores: Number(c.editores),
    publicacoes: Number(c.publicacoes),
    encerradaEm: c.encerrada_em,
  }));
}

export type MovimentoPeriodo = {
  tipo: "ganho_aprovado" | "saque_pago";
  id: string;
  em: string;
  editor: string;
  descricao: string;
  valor: number;
  referencia: string | null;
};

/** Ganhos aprovados e saques pagos entre duas datas (ISO, fim exclusivo). Máximo 2.000 de cada. */
export async function movimentosDoPeriodo(inicioISO: string, fimISO: string): Promise<MovimentoPeriodo[]> {
  await requireAdmin();
  if (isDemoMode) return [];
  const supabase = await createClient();
  const [ganhos, saques] = await Promise.all([
    supabase
      .from("earnings")
      .select("id, user_id, campaign_id, submission_id, amount_cents, approved_at, views_from, views_to")
      .in("status", ["aprovado", "pago"])
      .gte("approved_at", inicioISO)
      .lt("approved_at", fimISO)
      .order("approved_at", { ascending: false })
      .limit(2000),
    supabase
      .from("withdrawals")
      .select("id, user_id, amount_cents, paid_at, payment_reference, pix_key_type")
      .eq("status", "pago")
      .gte("paid_at", inicioISO)
      .lt("paid_at", fimISO)
      .order("paid_at", { ascending: false })
      .limit(2000),
  ]);
  const g = ganhos.data ?? [];
  const s = saques.data ?? [];
  const ids = (lista: Record<string, unknown>[], campo: string) => [...new Set(lista.map((x) => x[campo] as string))];
  const [perfis, campanhas, publicacoes] = await Promise.all([
    supabase.from("profiles").select("id, full_name").in("id", [...ids(g, "user_id"), ...ids(s, "user_id")]),
    supabase.from("campaigns").select("id, name").in("id", ids(g, "campaign_id")),
    supabase.from("submissions").select("id, title").in("id", ids(g, "submission_id")),
  ]);
  const nome = new Map((perfis.data ?? []).map((p) => [p.id as string, p.full_name as string]));
  const camp = new Map((campanhas.data ?? []).map((c) => [c.id as string, c.name as string]));
  const pub = new Map((publicacoes.data ?? []).map((p) => [p.id as string, p.title as string]));

  const movimentos: MovimentoPeriodo[] = [
    ...g.map((x) => ({
      tipo: "ganho_aprovado" as const,
      id: x.id as string,
      em: x.approved_at as string,
      editor: nome.get(x.user_id as string) ?? "—",
      descricao: `${camp.get(x.campaign_id as string) ?? "Campanha"} · ${pub.get(x.submission_id as string) ?? "Publicação"} (${Number(x.views_from)}–${Number(x.views_to)} views)`,
      valor: Number(x.amount_cents),
      referencia: null,
    })),
    ...s.map((x) => ({
      tipo: "saque_pago" as const,
      id: x.id as string,
      em: x.paid_at as string,
      editor: nome.get(x.user_id as string) ?? "—",
      descricao: `Saque via Pix (${x.pix_key_type as string})`,
      valor: Number(x.amount_cents),
      referencia: (x.payment_reference as string | null) ?? null,
    })),
  ];
  return movimentos.sort((a, b) => (a.em < b.em ? 1 : -1));
}

/** Editores para o ajuste manual (com o saldo atual). */
export async function editoresComSaldo(): Promise<{ id: string; nome: string; disponivel: number }[]> {
  await requireAdmin();
  if (isDemoMode) return [{ id: "demo-assinante", nome: "Editor Exemplo", disponivel: 3_200 }];
  const supabase = await createClient();
  const [{ data: carteiras }, { data: perfis }] = await Promise.all([
    supabase.from("wallets").select("user_id, available_cents").limit(1000),
    supabase.from("profiles").select("id, full_name, role").eq("role", "editor").order("full_name").limit(1000),
  ]);
  const saldo = new Map((carteiras ?? []).map((w) => [w.user_id as string, Number(w.available_cents)]));
  return (perfis ?? []).map((p) => ({ id: p.id as string, nome: p.full_name as string, disponivel: saldo.get(p.id as string) ?? 0 }));
}
