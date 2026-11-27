/**
 * Datas no horário de Brasília.
 * O banco guarda data + hora + fuso (timestamptz). As telas mostram só o dia,
 * sempre convertido para America/Sao_Paulo (sem horário de verão desde 2019: -03:00).
 */

export const FUSO = "America/Sao_Paulo";
const OFFSET = "-03:00";
const SO_DATA = /^\d{4}-\d{2}-\d{2}$/;

const paraAAAAMMDD = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "2026-11-30T02:59:59+00:00" → "2026-11-29" (o dia em Brasília). Datas puras passam direto. */
export function paraDataLocal(iso: string): string {
  if (SO_DATA.test(iso)) return iso;
  return paraAAAAMMDD.format(new Date(iso));
}

/** "2026-11-29" (ou um timestamp) → "29/11/2026" */
export function formatDateBR(iso: string): string {
  const [y, m, d] = paraDataLocal(iso).split("-");
  return `${d}/${m}/${y}`;
}

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** "2026-11-07T17:30:00Z" → "07/11/2026, 14:30" */
export function formatDataHoraBR(iso: string): string {
  return dataHora.format(new Date(iso));
}

/** Agora, em ISO. Chamar só no servidor, depois de ler a sessão (página dinâmica). */
export function agoraISO(): string {
  return new Date().toISOString();
}

/** Começo do dia escolhido, em Brasília. */
export function inicioDoDia(data: string): string {
  return `${data}T00:00:00${OFFSET}`;
}

/** Último segundo do dia escolhido, em Brasília (a campanha vale o dia inteiro). */
export function fimDoDia(data: string): string {
  return `${data}T23:59:59${OFFSET}`;
}

/** A string é uma data real no formato AAAA-MM-DD? (recusa 2026-02-31) */
export function dataValida(data: string): boolean {
  if (!SO_DATA.test(data)) return false;
  const [y, m, d] = data.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
