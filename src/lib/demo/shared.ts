/**
 * ⚠️ DADOS DEMONSTRATIVOS — tudo nesta pasta (src/lib/demo) é fictício.
 * Serve para visualizar as telas antes de ligar o banco de dados real.
 * Nenhum nome, valor ou métrica aqui representa uma pessoa ou campanha real.
 */

import type { BadgeTone } from "@/components/ui/badge";

/** "Hoje" fixo dos dados demo, para os números não mudarem a cada dia. */
export const DEMO_HOJE = "2026-11-05";

export type Rede = "tiktok" | "instagram" | "youtube";

export const REDE_LABEL: Record<Rede, string> = {
  tiktok: "TikTok",
  instagram: "Instagram",
  youtube: "YouTube",
};

export type StatusPublicacao = "em_analise" | "aprovada" | "recusada";

export const STATUS_PUBLICACAO: Record<StatusPublicacao, { label: string; tone: BadgeTone }> = {
  em_analise: { label: "Em análise", tone: "info" },
  aprovada: { label: "Aprovada", tone: "ok" },
  recusada: { label: "Recusada", tone: "danger" },
};

export type CampanhaDemo = {
  id: string;
  nome: string;
  redes: Rede[];
  valorCentavos: number;
  viewsPorLote: number;
  metaMinimaViews: number;
  orcamentoTotalCentavos: number;
  orcamentoComprometidoCentavos: number;
  limiteIndividualCentavos: number | null;
  inicio: string;
  fim: string;
  status: "ativa" | "pausada" | "encerrada";
};

export const CAMPANHAS_DEMO: CampanhaDemo[] = [
  {
    id: "c1",
    nome: "Lábia Responde — Temporada 3",
    redes: ["tiktok", "instagram", "youtube"],
    valorCentavos: 1_000,
    viewsPorLote: 10_000,
    metaMinimaViews: 5_000,
    orcamentoTotalCentavos: 3_000_000,
    orcamentoComprometidoCentavos: 1_842_000,
    limiteIndividualCentavos: 150_000,
    inicio: "2026-10-15",
    fim: "2026-11-30",
    status: "ativa",
  },
  {
    id: "c2",
    nome: "Cortes do Podcast #48",
    redes: ["tiktok", "youtube"],
    valorCentavos: 800,
    viewsPorLote: 10_000,
    metaMinimaViews: 10_000,
    orcamentoTotalCentavos: 1_200_000,
    orcamentoComprometidoCentavos: 987_000,
    limiteIndividualCentavos: 80_000,
    inicio: "2026-10-20",
    fim: "2026-11-15",
    status: "ativa",
  },
  {
    id: "c3",
    nome: "Desafio Lábia de Cachorro",
    redes: ["instagram", "tiktok"],
    valorCentavos: 1_500,
    viewsPorLote: 20_000,
    metaMinimaViews: 20_000,
    orcamentoTotalCentavos: 2_000_000,
    orcamentoComprometidoCentavos: 415_000,
    limiteIndividualCentavos: 200_000,
    inicio: "2026-11-01",
    fim: "2026-12-10",
    status: "ativa",
  },
  {
    id: "c4",
    nome: "Bastidores da Gravação",
    redes: ["instagram"],
    valorCentavos: 600,
    viewsPorLote: 10_000,
    metaMinimaViews: 5_000,
    orcamentoTotalCentavos: 800_000,
    orcamentoComprometidoCentavos: 120_000,
    limiteIndividualCentavos: 50_000,
    inicio: "2026-10-25",
    fim: "2026-12-20",
    status: "pausada",
  },
  {
    id: "c5",
    nome: "Especial 1 Milhão",
    redes: ["tiktok", "instagram", "youtube"],
    valorCentavos: 1_200,
    viewsPorLote: 10_000,
    metaMinimaViews: 5_000,
    orcamentoTotalCentavos: 1_500_000,
    orcamentoComprometidoCentavos: 1_500_000,
    limiteIndividualCentavos: 100_000,
    inicio: "2026-09-01",
    fim: "2026-10-10",
    status: "encerrada",
  },
];

/** Rótulos dos últimos 14 dias (23/10 → 05/11). */
export const DIAS_14 = [
  "23/10", "24/10", "25/10", "26/10", "27/10", "28/10", "29/10",
  "30/10", "31/10", "01/11", "02/11", "03/11", "04/11", "05/11",
];

// Mantido aqui para as telas que já importam deste arquivo; a regra mora em lib/dates.
export { formatDateBR } from "@/lib/dates";

export function diasEntre(deISO: string, ateISO: string): number {
  return Math.round((Date.parse(ateISO) - Date.parse(deISO)) / 86_400_000);
}
