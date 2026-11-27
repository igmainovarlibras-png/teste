/**
 * Contas dos DASHBOARDS a partir de dados REAIS já lidos do banco.
 * Nada aqui inventa número: lista vazia → zero. Sem dependências do Next,
 * para rodar em `npm test`.
 */

const DIA_MS = 86_400_000;

type StatusPub = "aguardando" | "em_analise" | "aprovada" | "recusada" | "removida";

export type ResumoPublicacoes = {
  enviadas: number;
  emAnalise: number;
  aprovadas: number;
  recusadas: number;
  /** Soma das views VERIFICADAS das publicações aprovadas (informadas pelo editor nunca entram). */
  viewsVerificadas: number;
  /** Aprovadas que ainda não tiveram nenhuma conferência. */
  aprovadasSemVerificacao: number;
};

export function resumirPublicacoes(
  pubs: { status: StatusPub; viewsVerificadas: number | null }[],
): ResumoPublicacoes {
  const r: ResumoPublicacoes = {
    enviadas: pubs.length,
    emAnalise: 0,
    aprovadas: 0,
    recusadas: 0,
    viewsVerificadas: 0,
    aprovadasSemVerificacao: 0,
  };
  for (const p of pubs) {
    if (p.status === "aguardando" || p.status === "em_analise") r.emAnalise++;
    else if (p.status === "recusada") r.recusadas++;
    else if (p.status === "aprovada") {
      r.aprovadas++;
      if (p.viewsVerificadas === null) r.aprovadasSemVerificacao++;
      else r.viewsVerificadas += p.viewsVerificadas;
    }
  }
  return r;
}

/** Ganho (centavos) de cada publicação, sem os ganhos cancelados. */
export function ganhosPorPublicacao(
  ganhos: { publicacaoId: string; valor: number; situacao: "pendente" | "aprovado" | "pago" | "cancelado" }[],
): Map<string, number> {
  const m = new Map<string, number>();
  for (const g of ganhos) {
    if (g.situacao === "cancelado") continue;
    m.set(g.publicacaoId, (m.get(g.publicacaoId) ?? 0) + g.valor);
  }
  return m;
}

/** Dias inteiros até `iso` (0 se já passou). */
export function diasRestantes(iso: string, agora: Date): number {
  return Math.max(0, Math.ceil((Date.parse(iso) - agora.getTime()) / DIA_MS));
}

/** Quantas datas (ISO) caem nos últimos `dias` dias. */
export function contarUltimosDias(datas: string[], dias: number, agora: Date): number {
  const desde = agora.getTime() - dias * DIA_MS;
  return datas.filter((d) => Date.parse(d) >= desde).length;
}

/** Soma dias a uma data AAAA-MM-DD. */
export function somarDias(data: string, dias: number): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Uso de 0 a 1 (0 quando o total é zero — nunca divide por zero). */
export function proporcao(parte: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.min(1, Math.max(0, parte / total));
}
