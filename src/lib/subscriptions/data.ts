import "server-only";
/**
 * HISTÓRICO DE ASSINATURAS (só auditoria). A plataforma é gratuita desde 2026-11-27:
 * estes registros antigos só são consultados pelo admin, nunca para liberar acesso.
 */
import { situacaoPeriodo, type SituacaoPeriodo, type StatusAssinatura } from "./regras";

/** Um período de assinatura (cada ativação ou renovação é um período). */
export type PeriodoAssinatura = {
  id: string;
  plano: string;
  precoCentavos: number;
  dias: number;
  inicio: string | null;
  fim: string | null;
  status: StatusAssinatura;
  situacao: SituacaoPeriodo;
  canceladaEm: string | null;
};

export type LinhaAssinatura = {
  id: string;
  status: StatusAssinatura;
  price_cents: number;
  duration_days: number;
  starts_at: string | null;
  ends_at: string | null;
  canceled_at: string | null;
  plans: { name: string } | null;
};

export const COLUNAS_PERIODO = "id, status, price_cents, duration_days, starts_at, ends_at, canceled_at, plans(name)";

export function periodoDaLinha(r: LinhaAssinatura, agora: Date): PeriodoAssinatura {
  return {
    id: r.id,
    plano: r.plans?.name ?? "Plano",
    precoCentavos: Number(r.price_cents),
    dias: Number(r.duration_days),
    inicio: r.starts_at,
    fim: r.ends_at,
    status: r.status,
    situacao: situacaoPeriodo({ status: r.status, inicio: r.starts_at, fim: r.ends_at }, agora),
    canceladaEm: r.canceled_at,
  };
}

/* ⚠️ DADOS DEMONSTRATIVOS — histórico dos perfis de teste. */
const HISTORICO_DEMO: Record<string, LinhaAssinatura[]> = {
  "demo-assinante": [
    {
      id: "demo-sub-1",
      status: "ativa",
      price_cents: 42_500,
      duration_days: 60,
      starts_at: "2026-10-19T12:00:00-03:00",
      ends_at: "2026-12-18T12:00:00-03:00",
      canceled_at: null,
      plans: { name: "Plano Bimestral" },
    },
  ],
  "demo-editor-d": [
    {
      id: "demo-sub-3",
      status: "ativa",
      price_cents: 42_500,
      duration_days: 60,
      starts_at: "2026-09-13T12:00:00-03:00",
      ends_at: "2026-11-12T12:00:00-03:00",
      canceled_at: null,
      plans: { name: "Plano Bimestral" },
    },
  ],
  "demo-vencido": [
    {
      id: "demo-sub-2",
      status: "expirada",
      price_cents: 42_500,
      duration_days: 60,
      starts_at: "2026-08-29T12:00:00-03:00",
      ends_at: "2026-10-28T12:00:00-03:00",
      canceled_at: null,
      plans: { name: "Plano Bimestral" },
    },
  ],
};

export function historicoDemo(userId: string): LinhaAssinatura[] {
  return HISTORICO_DEMO[userId] ?? [];
}
