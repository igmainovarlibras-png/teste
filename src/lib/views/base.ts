import type { BadgeTone } from "@/components/ui/badge";

/**
 * BASE DE VIEWS PARA PAGAMENTO — tradução para a tela.
 * A regra mora no banco (private.base_pagavel): uma fonte por publicação
 * (manual OU API, a verificada mais recente), nunca soma; divergência fica
 * fora da base até o admin decidir. Informadas pelo editor nunca entram.
 * Nenhum valor em dinheiro é calculado aqui.
 */

export type SituacaoBase = "sem_dados" | "ok" | "divergente" | "resolvida";
export type OrigemBase = "manual" | "api";

export type BasePagavel = {
  situacao: SituacaoBase;
  baseViews: number | null;
  baseOrigem: OrigemBase | null;
  manualLeitura: number | null;
  manualViews: number | null;
  manualEm: string | null;
  apiLeitura: number | null;
  apiViews: number | null;
  apiEm: string | null;
  /** Diferença relativa entre manual e API (0 a 1). */
  diferenca: number | null;
};

/** Mesmos números do banco (para os textos de ajuda). */
export const TOLERANCIA_DIVERGENCIA = 0.1;
export const JANELA_COMPARACAO_HORAS = 48;

export const ROTULO_BASE: Record<SituacaoBase, { label: string; tone: BadgeTone; explicacao: string }> = {
  sem_dados: { label: "Sem conferência", tone: "neutral", explicacao: "Ainda não há visualizações verificadas." },
  ok: { label: "Pronta", tone: "ok", explicacao: "Vale a leitura verificada mais recente (manual ou API), nunca a soma." },
  divergente: {
    label: "Divergente",
    tone: "warn",
    explicacao: "A conferência manual e a API não batem: fica fora da base até a equipe decidir.",
  },
  resolvida: { label: "Resolvida", tone: "info", explicacao: "A equipe escolheu qual leitura vale e justificou." },
};

export const ROTULO_ORIGEM_BASE: Record<OrigemBase, string> = {
  manual: "conferência manual",
  api: "API oficial",
};

type LinhaBase = {
  situacao: SituacaoBase;
  base_views: number | null;
  base_origem: OrigemBase | null;
  manual_leitura: number | null;
  manual_views: number | null;
  manual_em: string | null;
  api_leitura: number | null;
  api_views: number | null;
  api_em: string | null;
  diferenca: number | string | null;
};

const n = (v: number | string | null) => (v === null ? null : Number(v));

export function baseDaLinha(r: LinhaBase): BasePagavel {
  return {
    situacao: r.situacao,
    baseViews: n(r.base_views),
    baseOrigem: r.base_origem,
    manualLeitura: n(r.manual_leitura),
    manualViews: n(r.manual_views),
    manualEm: r.manual_em,
    apiLeitura: n(r.api_leitura),
    apiViews: n(r.api_views),
    apiEm: r.api_em,
    diferenca: n(r.diferenca),
  };
}

export const BASE_VAZIA: BasePagavel = {
  situacao: "sem_dados",
  baseViews: null,
  baseOrigem: null,
  manualLeitura: null,
  manualViews: null,
  manualEm: null,
  apiLeitura: null,
  apiViews: null,
  apiEm: null,
  diferenca: null,
};
