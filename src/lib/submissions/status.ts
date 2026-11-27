import type { BadgeTone } from "@/components/ui/badge";

/**
 * Situações da publicação e o que o admin pode fazer em cada uma.
 * As MESMAS regras ficam no banco (admin_avaliar_publicacao); aqui é só
 * para mostrar os botões certos.
 */

export type StatusPublicacao = "aguardando" | "em_analise" | "aprovada" | "recusada" | "removida";

export const STATUS_PUBLICACAO_LISTA: StatusPublicacao[] = ["aguardando", "em_analise", "aprovada", "recusada", "removida"];

export const ROTULO_PUBLICACAO: Record<StatusPublicacao, { label: string; tone: BadgeTone; explicacao: string }> = {
  aguardando: {
    label: "Aguardando análise",
    tone: "neutral",
    explicacao: "Recebida. A equipe ainda vai analisar.",
  },
  em_analise: {
    label: "Em análise",
    tone: "info",
    explicacao: "A equipe está conferindo esta publicação.",
  },
  aprovada: {
    label: "Aprovada",
    tone: "ok",
    explicacao: "Publicação válida. Os ganhos só são calculados quando as visualizações forem verificadas.",
  },
  recusada: {
    label: "Reprovada",
    tone: "danger",
    explicacao: "A publicação não atende às regras da campanha.",
  },
  removida: {
    label: "Removida",
    tone: "warn",
    explicacao: "A publicação foi invalidada pela equipe.",
  },
};

export type AcaoAvaliacao = "analisar" | "aprovar" | "reprovar" | "invalidar" | "reabrir";

export const DESTINO_ACAO: Record<AcaoAvaliacao, StatusPublicacao> = {
  analisar: "em_analise",
  aprovar: "aprovada",
  reprovar: "recusada",
  invalidar: "removida",
  reabrir: "aguardando",
};

/** Botões que aparecem para cada situação (espelho das regras do banco). */
export const ACOES_POR_STATUS: Record<StatusPublicacao, AcaoAvaliacao[]> = {
  aguardando: ["analisar", "aprovar", "reprovar", "invalidar"],
  em_analise: ["aprovar", "reprovar", "invalidar"],
  aprovada: ["invalidar"],
  recusada: ["reabrir"],
  removida: [],
};

export function exigeMotivo(acao: AcaoAvaliacao): boolean {
  return acao === "reprovar" || acao === "invalidar";
}

export function isStatusPublicacao(v: unknown): v is StatusPublicacao {
  return typeof v === "string" && (STATUS_PUBLICACAO_LISTA as string[]).includes(v);
}
