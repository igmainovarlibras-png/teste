import { dataValida, inicioDoDia } from "../dates.ts";

/** Soma dias a uma data AAAA-MM-DD. */
export function somarDias(data: string, dias: number): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export const PRESETS_PERIODO = [7, 30, 90] as const;

/**
 * Período do relatório (datas no horário de Brasília). Padrão: últimos 30 dias.
 * Devolve também o intervalo em ISO para o banco (fim EXCLUSIVO: início do dia seguinte).
 */
export function resolverPeriodo(
  entrada: { de?: string; ate?: string; dias?: string },
  hoje: string,
): { inicio: string; fim: string; inicioISO: string; fimISO: string; preset: number | null; aviso: string | null } {
  const preset = PRESETS_PERIODO.find((p) => String(p) === entrada.dias) ?? null;
  let fim = entrada.ate && dataValida(entrada.ate) ? entrada.ate : hoje;
  let inicio = entrada.de && dataValida(entrada.de) ? entrada.de : somarDias(fim, -((preset ?? 30) - 1));
  if (preset) {
    fim = hoje;
    inicio = somarDias(hoje, -(preset - 1));
  }
  let aviso: string | null = null;
  if (inicio > fim) {
    [inicio, fim] = [fim, inicio];
    aviso = "As datas estavam invertidas e foram trocadas.";
  }
  if (somarDias(inicio, 366) <= fim) {
    inicio = somarDias(fim, -365);
    aviso = "O período máximo é de 1 ano: ajustamos o início.";
  }
  return { inicio, fim, inicioISO: inicioDoDia(inicio), fimISO: inicioDoDia(somarDias(fim, 1)), preset, aviso };
}

/** Célula de CSV segura (aspas e fórmulas de planilha neutralizadas). */
export function celulaCsv(valor: string | number | null): string {
  let t = valor === null ? "" : String(valor);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return `"${t.replace(/"/g, '""')}"`;
}

/** Centavos → "1234,56" (formato que o Excel brasileiro entende como número). */
export function reaisCsv(centavos: number): string {
  const sinal = centavos < 0 ? "-" : "";
  const abs = Math.abs(centavos);
  return `${sinal}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}
