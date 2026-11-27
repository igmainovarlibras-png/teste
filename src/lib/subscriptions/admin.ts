import "server-only";
import { requireAdmin } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/campaigns/arquivos";
import { DEMO_USERS } from "@/lib/demo/users";
import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { COLUNAS_PERIODO, historicoDemo, periodoDaLinha, type LinhaAssinatura, type PeriodoAssinatura } from "./data";
import { situacaoAssinante, type SituacaoAssinante } from "./regras";

/**
 * Leituras do painel de ASSINATURAS (só admin).
 * O e-mail vem do login (auth.users) por uma função do banco que
 * recusa quem não é administrador.
 */

export type Assinante = {
  userId: string;
  nome: string;
  email: string | null;
  cadastradoEm: string;
  ativa: boolean;
  teveAssinatura: boolean;
  plano: string | null;
  /** Até quando está coberto (inclui renovação agendada). */
  validaAte: string | null;
  /** Quando o último período terminou (se não está ativa). */
  terminouEm: string | null;
  situacao: SituacaoAssinante;
};

/** Período do histórico com os detalhes que só o admin vê. */
export type PeriodoAdmin = PeriodoAssinatura & {
  referencia: string | null;
  observacao: string | null;
  ativadaPor: string | null;
  motivoCancelamento: string | null;
  registradaEm: string;
};

type LinhaAssinante = {
  user_id: string;
  nome: string;
  email: string | null;
  cadastrado_em: string;
  ativa: boolean;
  teve_assinatura: boolean;
  plano: string | null;
  valida_ate: string | null;
  terminou_em: string | null;
};

function assinanteDaLinha(r: LinhaAssinante, agora: Date): Assinante {
  const base = {
    userId: r.user_id,
    nome: r.nome,
    email: r.email,
    cadastradoEm: r.cadastrado_em,
    ativa: r.ativa,
    teveAssinatura: r.teve_assinatura,
    plano: r.plano,
    validaAte: r.valida_ate,
    terminouEm: r.terminou_em,
  };
  return { ...base, situacao: situacaoAssinante(base, agora) };
}

/* ---------------------------------------------------------------- */
/* ⚠️ DADOS DEMONSTRATIVOS                                          */
/* ---------------------------------------------------------------- */
const ASSINANTES_DEMO: LinhaAssinante[] = [
  {
    user_id: DEMO_USERS.assinante.id,
    nome: DEMO_USERS.assinante.name,
    email: DEMO_USERS.assinante.email,
    cadastrado_em: "2026-10-18T10:00:00-03:00",
    ativa: true,
    teve_assinatura: true,
    plano: "Plano Bimestral",
    valida_ate: "2026-12-18T12:00:00-03:00",
    terminou_em: null,
  },
  {
    user_id: "demo-editor-d",
    nome: "Editor Demonstração D",
    email: "editor-d@demo.local",
    cadastrado_em: "2026-10-10T10:00:00-03:00",
    ativa: true,
    teve_assinatura: true,
    plano: "Plano Bimestral",
    valida_ate: "2026-11-12T12:00:00-03:00",
    terminou_em: null,
  },
  {
    user_id: DEMO_USERS.vencido.id,
    nome: DEMO_USERS.vencido.name,
    email: DEMO_USERS.vencido.email,
    cadastrado_em: "2026-09-27T10:00:00-03:00",
    ativa: false,
    teve_assinatura: true,
    plano: "Plano Bimestral",
    valida_ate: null,
    terminou_em: "2026-10-28T12:00:00-03:00",
  },
  {
    user_id: DEMO_USERS.gratuito.id,
    nome: DEMO_USERS.gratuito.name,
    email: DEMO_USERS.gratuito.email,
    cadastrado_em: "2026-11-01T10:00:00-03:00",
    ativa: false,
    teve_assinatura: false,
    plano: null,
    valida_ate: null,
    terminou_em: null,
  },
];

/* ---------------------------------------------------------------- */
/* API usada pelas telas                                             */
/* ---------------------------------------------------------------- */

/** Todos os editores com a situação da assinatura (ordem alfabética). */
export async function listarAssinantes(): Promise<Assinante[]> {
  await requireAdmin();
  const agora = new Date();
  if (isDemoMode) return ASSINANTES_DEMO.map((r) => assinanteDaLinha(r, agora));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_listar_assinantes");
  if (error || !data) {
    console.warn(`[admin/assinaturas] erro ao listar · code=${error?.code ?? "?"}`);
    return [];
  }
  return (data as LinhaAssinante[]).map((r) => assinanteDaLinha(r, agora));
}

export async function buscarAssinante(userId: string): Promise<Assinante | null> {
  await requireAdmin();
  const agora = new Date();
  if (isDemoMode) {
    const r = ASSINANTES_DEMO.find((a) => a.user_id === userId);
    return r ? assinanteDaLinha(r, agora) : null;
  }
  if (!UUID_RE.test(userId)) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_listar_assinantes", { p_user_id: userId });
  const linha = (data as LinhaAssinante[] | null)?.[0];
  if (error || !linha) return null;
  return assinanteDaLinha(linha, agora);
}

type LinhaAdmin = LinhaAssinatura & {
  payment_reference: string | null;
  notes: string | null;
  activated_by: string | null;
  cancel_reason: string | null;
  created_at: string;
};

/** Histórico completo de um editor (mais recente primeiro). */
export async function historicoAdmin(userId: string): Promise<PeriodoAdmin[]> {
  await requireAdmin();
  const agora = new Date();
  if (isDemoMode) {
    return historicoDemo(userId).map((r) => ({
      ...periodoDaLinha(r, agora),
      referencia: null,
      observacao: null,
      ativadaPor: "Admin Demonstração",
      motivoCancelamento: null,
      registradaEm: r.starts_at ?? "2026-10-01T12:00:00-03:00",
    }));
  }
  if (!UUID_RE.test(userId)) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("subscriptions")
    .select(`${COLUNAS_PERIODO}, payment_reference, notes, activated_by, cancel_reason, created_at`)
    .eq("user_id", userId)
    .order("starts_at", { ascending: false, nullsFirst: false })
    .returns<LinhaAdmin[]>();
  if (error || !data) {
    console.warn(`[admin/assinaturas] erro ao ler histórico · code=${error?.code ?? "?"}`);
    return [];
  }

  // Nome de quem ativou (o admin enxerga todos os perfis).
  const ids = [...new Set(data.map((r) => r.activated_by).filter((id): id is string => Boolean(id)))];
  const nomes = new Map<string, string>();
  if (ids.length > 0) {
    const { data: perfis } = await supabase.from("profiles").select("id, full_name").in("id", ids);
    for (const p of perfis ?? []) nomes.set(p.id as string, p.full_name as string);
  }

  return data.map((r) => ({
    ...periodoDaLinha(r, agora),
    referencia: r.payment_reference,
    observacao: r.notes,
    ativadaPor: r.activated_by ? (nomes.get(r.activated_by) ?? null) : null,
    motivoCancelamento: r.cancel_reason,
    registradaEm: r.created_at,
  }));
}
