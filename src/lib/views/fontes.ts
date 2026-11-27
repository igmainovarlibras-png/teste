/**
 * FONTES DE VISUALIZAÇÕES — de onde cada leitura pode vir.
 *
 * Cada leitura no banco (submission_metrics) guarda `source` e `source_kind`:
 *   • editor  → informado pelo editor (nunca conta como válido)
 *   • manual  → conferência manual pela equipe (com justificativa)
 *   • api     → API OFICIAL da rede (TikTok, Instagram, YouTube)
 *
 * PARA PAGAMENTO valem a conferência manual E as APIs oficiais (nunca as
 * informadas pelo editor). A regra fica no banco (private.base_pagavel): uma
 * leitura por publicação — a verificada mais recente —, nunca a soma; se
 * manual e API divergirem, a publicação sai da base até o admin decidir.
 *
 * As APIs ainda NÃO estão conectadas. Nada aqui chama rede social nenhuma,
 * não há simulação e não há raspagem de páginas (scraping). Para ligar uma API
 * depois, sem reconstruir nada:
 *   1. cadastrar a integração em `metric_integrations` (rede + nome) e ativá-la;
 *   2. criar o conector (contrato `ConectorMetricas`) num servidor confiável;
 *   3. gravar cada leitura com `registrar_leitura_api(...)` usando a chave de
 *      serviço (só o servidor tem). O banco exige: integração ATIVA da mesma
 *      rede, publicação aprovada, vídeo igual ao da publicação, data válida,
 *      resposta original guardada (`raw`) e id da leitura sem repetição.
 */
import type { RedeSocial } from "@/lib/submissions/links";
import type { OrigemMetrica } from "./regras";

export type TipoOrigem = "editor" | "manual" | "api";

export type FonteMetrica = {
  origem: OrigemMetrica;
  tipo: TipoOrigem;
  nome: string;
  rede: RedeSocial | null;
  situacao: "ativa" | "nao_conectada";
  contaComoValida: boolean;
  descricao: string;
};

export const FONTES: FonteMetrica[] = [
  {
    origem: "ajuste_admin",
    tipo: "manual",
    nome: "Conferência manual pela equipe",
    rede: null,
    situacao: "ativa",
    contaComoValida: true,
    descricao:
      "O admin abre o post, anota o total e as válidas e explica como conferiu. Vale para pagamento; fica no histórico com quem conferiu e quando.",
  },
  {
    origem: "informado_editor",
    tipo: "editor",
    nome: "Informado pelo editor",
    rede: null,
    situacao: "ativa",
    contaComoValida: false,
    descricao: "Número e print opcional enviados pelo editor. Servem de apoio para conferir; nunca contam como válidos.",
  },
  {
    origem: "tiktok_api",
    tipo: "api",
    nome: "API oficial do TikTok",
    rede: "tiktok",
    situacao: "nao_conectada",
    contaComoValida: true,
    descricao: "Precisa de um app aprovado no TikTok for Developers e da autorização de cada criador.",
  },
  {
    origem: "instagram_api",
    tipo: "api",
    nome: "API oficial do Instagram",
    rede: "instagram",
    situacao: "nao_conectada",
    contaComoValida: true,
    descricao: "Precisa de um app na Meta, conta profissional do criador e a autorização dele.",
  },
  {
    origem: "youtube_api",
    tipo: "api",
    nome: "API oficial do YouTube",
    rede: "youtube",
    situacao: "nao_conectada",
    contaComoValida: true,
    descricao: "YouTube Data API com uma chave do Google Cloud (estatísticas públicas do vídeo).",
  },
];

/**
 * Leitura vinda de uma API oficial — exatamente o que `registrar_leitura_api` recebe.
 * `respostaOriginal` vai para a coluna `raw` (prova); `idLeitura` impede gravar a mesma leitura duas vezes.
 */
export type LeituraApi = {
  total: number;
  validas: number;
  coletadoEm: string;
  idLeitura: string;
  idVideo: string;
  respostaOriginal: unknown;
};

/** Contrato que cada conector oficial vai cumprir. Nenhum está implementado ainda. */
export interface ConectorMetricas {
  origem: Extract<OrigemMetrica, "tiktok_api" | "instagram_api" | "youtube_api">;
  rede: RedeSocial;
  buscar(publicacao: { link: string; idExterno: string | null }): Promise<LeituraApi>;
}

/** Vazio de propósito: nenhuma API está conectada. */
export const CONECTORES: Partial<Record<RedeSocial, ConectorMetricas>> = {};
