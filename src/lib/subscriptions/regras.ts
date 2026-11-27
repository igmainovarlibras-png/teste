/**
 * Leitura do HISTÓRICO de assinaturas antigas (só auditoria — a plataforma é gratuita).
 * Sem dependências do Next, para rodar em `npm test`.
 */

const DIA_MS = 86_400_000;

/** Avisar quando faltar até esta quantidade de dias. */
export const DIAS_AVISO_VENCIMENTO = 7;

export type SituacaoAssinante = "ativa" | "vencendo" | "vencida" | "gratuito";

export function diasAte(iso: string | null, agora: Date): number | null {
  if (!iso) return null;
  return Math.max(0, Math.ceil((Date.parse(iso) - agora.getTime()) / DIA_MS));
}

/** Situação do editor na lista do admin. */
export function situacaoAssinante(
  a: { ativa: boolean; teveAssinatura: boolean; validaAte: string | null },
  agora: Date,
): SituacaoAssinante {
  if (a.ativa) {
    const dias = diasAte(a.validaAte, agora);
    return dias !== null && dias <= DIAS_AVISO_VENCIMENTO ? "vencendo" : "ativa";
  }
  return a.teveAssinatura ? "vencida" : "gratuito";
}

export type StatusAssinatura = "pendente" | "ativa" | "expirada" | "cancelada";
export type SituacaoPeriodo = "valendo" | "agendada" | "vencida" | "cancelada" | "pendente";

/** Situação de um período do histórico. */
export function situacaoPeriodo(
  p: { status: StatusAssinatura; inicio: string | null; fim: string | null },
  agora: Date,
): SituacaoPeriodo {
  if (p.status === "cancelada") return "cancelada";
  if (p.status === "pendente" || !p.inicio || !p.fim) return "pendente";
  if (p.status === "expirada" || Date.parse(p.fim) <= agora.getTime()) return "vencida";
  return Date.parse(p.inicio) > agora.getTime() ? "agendada" : "valendo";
}
