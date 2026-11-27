import "server-only";
import { requireUser } from "@/lib/auth/session";
import { assinarUrls } from "@/lib/campaigns/data";
import { CAMPANHAS_DEMO } from "@/lib/demo/shared";
import type { RedeSocial } from "@/lib/submissions/links";
import { createClient } from "@/lib/supabase/server";
import { BUCKET_COMPROVANTES_SAQUE } from "./comprovante";
import { SAQUE_MINIMO_CENTAVOS, type SituacaoGanho, type SituacaoSaque, type TipoMovimento } from "./regras";

/**
 * DINHEIRO DO EDITOR (só leitura). Tudo vem do banco: o editor só enxerga o
 * que é dele (RLS + funções que usam o usuário logado). Valores em CENTAVOS.
 */

export type Carteira = {
  disponivel: number;
  pendente: number;
  sacado: number;
  saqueMinimo: number;
  saqueAberto: { id: string; valor: number; em: string } | null;
};

export type GanhoEditor = {
  id: string;
  campanha: string;
  /** Publicação que gerou este ganho (só leitura, para agrupar nas telas). */
  publicacaoId: string;
  titulo: string;
  rede: RedeSocial;
  viewsDe: number;
  viewsAte: number;
  valor: number;
  situacao: SituacaoGanho;
  limitadoPor: string | null;
  motivoCancelamento: string | null;
  criadoEm: string;
  aprovadoEm: string | null;
};

export type Movimento = {
  id: number;
  tipo: TipoMovimento;
  valor: number;
  saldoDepois: number;
  descricao: string | null;
  em: string;
};

export type SaqueEditor = {
  id: string;
  valor: number;
  tipoChave: string;
  chave: string;
  situacao: SituacaoSaque;
  pedidoEm: string;
  pagoEm: string | null;
  referencia: string | null;
  comprovanteUrl: string | null;
  motivo: string | null;
};

const CARTEIRA_VAZIA: Carteira = { disponivel: 0, pendente: 0, sacado: 0, saqueMinimo: SAQUE_MINIMO_CENTAVOS, saqueAberto: null };

/* ⚠️ DADOS DEMONSTRATIVOS — números fictícios, só para ver as telas. */
const nomeDemo = (id: string) => CAMPANHAS_DEMO.find((c) => c.id === id)?.nome ?? "Campanha";
const DEMO = {
  carteira: { disponivel: 3_200, pendente: 1_180, sacado: 2_000, saqueMinimo: SAQUE_MINIMO_CENTAVOS, saqueAberto: null } as Carteira,
  ganhos: (): GanhoEditor[] => [
    {
      id: "demo-g2",
      campanha: nomeDemo("c1"),
      publicacaoId: "demo-pub-2",
      titulo: "Virada no final",
      rede: "instagram",
      viewsDe: 0,
      viewsAte: 11_800,
      valor: 1_180,
      situacao: "pendente",
      limitadoPor: null,
      motivoCancelamento: null,
      criadoEm: "2026-11-08T09:00:00-03:00",
      aprovadoEm: null,
    },
    {
      id: "demo-g1",
      campanha: nomeDemo("c2"),
      publicacaoId: "demo-pub-0",
      titulo: "Corte demonstrativo",
      rede: "tiktok",
      viewsDe: 0,
      viewsAte: 52_000,
      valor: 5_200,
      situacao: "aprovado",
      limitadoPor: null,
      motivoCancelamento: null,
      criadoEm: "2026-11-02T10:00:00-03:00",
      aprovadoEm: "2026-11-03T11:00:00-03:00",
    },
  ],
  extrato: [
    { id: 2, tipo: "debito_saque", valor: -2_000, saldoDepois: 3_200, descricao: "Pedido de saque via Pix", em: "2026-11-04T15:00:00-03:00" },
    { id: 1, tipo: "credito_ganho", valor: 5_200, saldoDepois: 5_200, descricao: "Ganho aprovado", em: "2026-11-03T11:00:00-03:00" },
  ] as Movimento[],
  saques: [
    {
      id: "demo-s1",
      valor: 2_000,
      tipoChave: "email",
      chave: "editor@exemplo.com",
      situacao: "pago",
      pedidoEm: "2026-11-04T15:00:00-03:00",
      pagoEm: "2026-11-05T10:30:00-03:00",
      referencia: "E2E-DEMONSTRACAO",
      comprovanteUrl: null,
      motivo: null,
    },
  ] as SaqueEditor[],
};

const ehDemoAssinante = (u: { isDemo: boolean; demoPersona?: string }) => u.isDemo && u.demoPersona === "assinante";

export async function minhaCarteira(): Promise<Carteira> {
  const user = await requireUser();
  if (user.isDemo) return ehDemoAssinante(user) ? DEMO.carteira : CARTEIRA_VAZIA;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("minha_carteira").maybeSingle<{
    disponivel: number;
    pendente: number;
    sacado: number;
    saque_minimo: number;
    saque_aberto: string | null;
    saque_aberto_valor: number | null;
    saque_aberto_em: string | null;
  }>();
  if (error || !data) {
    if (error) console.warn(`[carteira] erro ao ler · code=${error.code ?? "?"}`);
    return CARTEIRA_VAZIA;
  }
  return {
    disponivel: Number(data.disponivel),
    pendente: Number(data.pendente),
    sacado: Number(data.sacado),
    saqueMinimo: Number(data.saque_minimo),
    saqueAberto: data.saque_aberto
      ? { id: data.saque_aberto, valor: Number(data.saque_aberto_valor), em: data.saque_aberto_em ?? "" }
      : null,
  };
}

export async function meusGanhos(): Promise<GanhoEditor[]> {
  const user = await requireUser();
  if (user.isDemo) return ehDemoAssinante(user) ? DEMO.ganhos() : [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("meus_ganhos");
  if (error) console.warn(`[ganhos] erro ao listar · code=${error.code ?? "?"}`);
  return (
    (data ?? []) as {
      id: string;
      campanha: string;
      publicacao_id: string;
      titulo: string;
      rede: RedeSocial;
      views_de: number;
      views_ate: number;
      valor: number;
      situacao: SituacaoGanho;
      limitado_por: string | null;
      motivo_cancelamento: string | null;
      criado_em: string;
      aprovado_em: string | null;
    }[]
  ).map((g) => ({
    id: g.id,
    campanha: g.campanha,
    publicacaoId: g.publicacao_id,
    titulo: g.titulo,
    rede: g.rede,
    viewsDe: Number(g.views_de),
    viewsAte: Number(g.views_ate),
    valor: Number(g.valor),
    situacao: g.situacao,
    limitadoPor: g.limitado_por,
    motivoCancelamento: g.motivo_cancelamento,
    criadoEm: g.criado_em,
    aprovadoEm: g.aprovado_em,
  }));
}

/** Extrato permanente (mais recente primeiro). */
export async function meuExtrato(): Promise<Movimento[]> {
  const user = await requireUser();
  if (user.isDemo) return ehDemoAssinante(user) ? DEMO.extrato : [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("transactions")
    .select("id, type, amount_cents, balance_after_cents, description, created_at")
    .eq("user_id", user.id)
    .order("id", { ascending: false })
    .limit(300);
  if (error) console.warn(`[extrato] erro ao listar · code=${error.code ?? "?"}`);
  return (data ?? []).map((t) => ({
    id: Number(t.id),
    tipo: t.type as TipoMovimento,
    valor: Number(t.amount_cents),
    saldoDepois: Number(t.balance_after_cents),
    descricao: (t.description as string | null) ?? null,
    em: t.created_at as string,
  }));
}

export async function meusSaques(): Promise<SaqueEditor[]> {
  const user = await requireUser();
  if (user.isDemo) return ehDemoAssinante(user) ? DEMO.saques : [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("withdrawals")
    .select("id, amount_cents, pix_key_type, pix_key, status, requested_at, paid_at, payment_reference, proof_path, failure_reason")
    .eq("user_id", user.id)
    .order("requested_at", { ascending: false })
    .limit(100);
  if (error) console.warn(`[saques] erro ao listar · code=${error.code ?? "?"}`);
  const linhas = data ?? [];
  const links = await assinarUrls(supabase, BUCKET_COMPROVANTES_SAQUE, linhas.map((s) => s.proof_path as string | null));
  return linhas.map((s) => ({
    id: s.id as string,
    valor: Number(s.amount_cents),
    tipoChave: s.pix_key_type as string,
    chave: s.pix_key as string,
    situacao: s.status as SituacaoSaque,
    pedidoEm: s.requested_at as string,
    pagoEm: (s.paid_at as string | null) ?? null,
    referencia: (s.payment_reference as string | null) ?? null,
    comprovanteUrl: s.proof_path ? (links.get(s.proof_path as string) ?? null) : null,
    motivo: (s.failure_reason as string | null) ?? null,
  }));
}
