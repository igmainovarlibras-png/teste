import { Badge } from "@/components/ui/badge";
import { formatDataHoraBR } from "@/lib/dates";
import { formatNumber } from "@/lib/format";
import { ROTULO_ORIGEM, ehVerificada, type OrigemMetrica } from "@/lib/views/regras";

export type LeituraHistorico = {
  id: number;
  total: number;
  validas: number;
  origem: OrigemMetrica;
  observacao: string | null;
  em: string;
  registradoPor?: string | null;
  /** Leituras de API: qual integração leu (e o id da leitura). */
  integracao?: string | null;
  comprovanteUrl?: string | null;
};

/** Histórico permanente de leituras de visualizações (mais recente primeiro). */
export function ViewsHistory({ leituras }: { leituras: LeituraHistorico[] }) {
  if (leituras.length === 0) {
    return <p className="text-sm text-ink-400">Nenhuma leitura registrada ainda.</p>;
  }
  return (
    <ol className="space-y-3">
      {leituras.map((l) => {
        const verificada = ehVerificada(l.origem);
        return (
          <li key={l.id} className="rounded-xl border border-ink-700 bg-ink-900 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-ink-100">
                {verificada ? (
                  <>
                    <strong className="tabular">{formatNumber(l.validas)}</strong> válidas
                    <span className="text-ink-400"> de {formatNumber(l.total)} no total</span>
                  </>
                ) : (
                  <>
                    <strong className="tabular">{formatNumber(l.total)}</strong> informadas
                  </>
                )}
              </p>
              <Badge tone={verificada ? "ok" : "neutral"}>{ROTULO_ORIGEM[l.origem]}</Badge>
            </div>
            <p className="mt-0.5 text-xs text-ink-400">
              {formatDataHoraBR(l.em)}
              {l.registradoPor && <> · por {l.registradoPor}</>}
              {l.integracao && <> · via {l.integracao}</>}
            </p>
            {l.observacao && <p className="mt-1 text-xs text-ink-300">{l.observacao}</p>}
            {l.comprovanteUrl && (
              <a
                href={l.comprovanteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-2 text-xs font-semibold text-gold-400 hover:text-gold-300"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- link assinado e temporário do Storage privado */}
                <img
                  src={l.comprovanteUrl}
                  alt="Print enviado pelo editor"
                  loading="lazy"
                  className="h-12 w-12 rounded-md border border-ink-700 object-cover"
                />
                Ver print (só evidência, não verifica nada)
              </a>
            )}
          </li>
        );
      })}
    </ol>
  );
}
