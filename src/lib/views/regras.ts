/**
 * Regras de exibição das visualizações. Quem decide é o banco
 * (informar_visualizacoes / admin_registrar_visualizacoes).
 * Sem dependências do Next, para rodar em `npm test`.
 */
import { parseInteiro } from "../campaigns/form.ts";

export const MAX_VIEWS = 100_000_000_000;
/** O editor informa no máximo uma vez a cada X horas por publicação (igual ao banco). */
export const HORAS_ENTRE_INFORMES = 6;

export type OrigemMetrica = "informado_editor" | "ajuste_admin" | "tiktok_api" | "instagram_api" | "youtube_api";

export const ROTULO_ORIGEM: Record<OrigemMetrica, string> = {
  informado_editor: "Informado pelo editor",
  ajuste_admin: "Conferido pela equipe",
  tiktok_api: "API oficial do TikTok",
  instagram_api: "API oficial do Instagram",
  youtube_api: "API oficial do YouTube",
};

/** Só as verificadas valem (as informadas nunca contam como válidas). */
export function ehVerificada(origem: OrigemMetrica): boolean {
  return origem !== "informado_editor";
}

/** "12.500" · "12500" → 12500. Recusa negativos, decimais e números absurdos. */
export function parseVisualizacoes(entrada: string): number | null {
  const n = parseInteiro(entrada);
  return n === null || n > MAX_VIEWS ? null : n;
}

/** Quando o editor pode informar de novo (null = já pode). */
export function proximoInformeEm(ultimoInforme: string | null, agora: Date): Date | null {
  if (!ultimoInforme) return null;
  const libera = new Date(Date.parse(ultimoInforme) + HORAS_ENTRE_INFORMES * 3_600_000);
  return libera > agora ? libera : null;
}
