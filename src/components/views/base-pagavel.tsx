import { Scale, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { formatDataHoraBR } from "@/lib/dates";
import { formatNumber, formatPercent } from "@/lib/format";
import {
  JANELA_COMPARACAO_HORAS,
  ROTULO_BASE,
  ROTULO_ORIGEM_BASE,
  TOLERANCIA_DIVERGENCIA,
  type BasePagavel,
} from "@/lib/views/base";
import type { Resolucao } from "@/lib/views/admin";

/** Selo curto: Pronta / Divergente / Resolvida / Sem conferência. */
export function BaseBadge({ base }: { base: Pick<BasePagavel, "situacao"> }) {
  const r = ROTULO_BASE[base.situacao];
  return (
    <Badge tone={r.tone} dot>
      {r.label}
    </Badge>
  );
}

/** Uma linha: "11.800 · conferência manual" (ou o motivo de não haver base). */
export function BaseLinha({ base }: { base: Pick<BasePagavel, "situacao" | "baseViews" | "baseOrigem"> }) {
  if (base.situacao === "divergente") {
    return <span className="text-warn-400">Em análise pela equipe</span>;
  }
  if (base.baseViews === null || base.baseOrigem === null) {
    return <span className="text-ink-400">Ainda sem conferência</span>;
  }
  return (
    <span>
      <strong className="tabular text-ink-100">{formatNumber(base.baseViews)}</strong>
      <span className="text-ink-400"> · {ROTULO_ORIGEM_BASE[base.baseOrigem]}</span>
    </span>
  );
}

/**
 * Quadro completo da base para pagamento (admin).
 * `acao` = botão de resolver a divergência.
 */
export function BaseBox({ base, acao }: { base: BasePagavel; acao?: ReactNode }) {
  const r = ROTULO_BASE[base.situacao];
  return (
    <section aria-label="Base de visualizações para pagamento" className="rounded-xl border border-ink-700 bg-ink-900 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-100">
          <Scale aria-hidden className="h-4 w-4 text-gold-400" /> Base para pagamento
        </h3>
        <BaseBadge base={base} />
      </div>

      <p className="mt-2 font-display text-2xl font-bold tabular">
        {base.situacao === "divergente" || base.baseViews === null ? "—" : formatNumber(base.baseViews)}
      </p>
      <p className="text-xs text-ink-400">
        {base.situacao !== "divergente" && base.baseOrigem
          ? `Vale a ${ROTULO_ORIGEM_BASE[base.baseOrigem]}${base.situacao === "resolvida" ? ", escolhida pela equipe" : ""}. Nunca somamos as fontes.`
          : r.explicacao}
      </p>

      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <Fonte titulo="Última conferência manual" views={base.manualViews} em={base.manualEm} />
        <Fonte titulo="Última leitura da API" views={base.apiViews} em={base.apiEm} vazio="Nenhuma (APIs ainda não conectadas)" />
      </dl>

      {base.situacao === "divergente" && (
        <div className="mt-3 flex gap-2 rounded-lg border border-warn-400/30 bg-warn-900 px-3 py-2 text-xs text-warn-400">
          <TriangleAlert aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <p>
            {base.diferenca !== null && <>Diferença de {formatPercent(base.diferenca)} entre as fontes. </>}O sistema não
            soma nem escolhe sozinho: decida qual leitura vale e explique o motivo.
          </p>
        </div>
      )}

      {acao && <div className="mt-3">{acao}</div>}

      <p className="mt-3 text-[11px] leading-relaxed text-ink-500">
        Divergência = manual e API com até {JANELA_COMPARACAO_HORAS}h entre si e mais de {formatPercent(TOLERANCIA_DIVERGENCIA)} de
        diferença, ou leitura nova mais de {formatPercent(TOLERANCIA_DIVERGENCIA)} menor que a da outra fonte. Isto é só o
        número de views; nenhum valor em dinheiro é calculado.
      </p>
    </section>
  );
}

function Fonte({ titulo, views, em, vazio = "Nenhuma" }: { titulo: string; views: number | null; em: string | null; vazio?: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-400">{titulo}</dt>
      <dd className="mt-0.5">
        {views === null ? (
          <span className="text-xs text-ink-500">{vazio}</span>
        ) : (
          <>
            <span className="font-semibold tabular text-ink-100">{formatNumber(views)}</span>
            {em && <span className="block text-xs text-ink-400">{formatDataHoraBR(em)}</span>}
          </>
        )}
      </dd>
    </div>
  );
}

/** Decisões sobre divergências (permanentes). */
export function ResolucoesHistory({ resolucoes }: { resolucoes: Resolucao[] }) {
  if (resolucoes.length === 0) return null;
  return (
    <div className="mt-4">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Decisões sobre divergências</h3>
      <ol className="space-y-2">
        {resolucoes.map((r) => (
          <li key={r.id} className="rounded-xl border border-info-400/20 bg-ink-900 px-3.5 py-2.5">
            <p className="text-sm text-ink-100">
              Valeu a {ROTULO_ORIGEM_BASE[r.origem]}: <strong className="tabular">{formatNumber(r.views)}</strong> válidas
            </p>
            <p className="mt-0.5 text-xs text-ink-400">
              {formatDataHoraBR(r.em)}
              {r.resolvidoPor && <> · por {r.resolvidoPor}</>}
            </p>
            <p className="mt-1 text-xs text-ink-300">{r.justificativa}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
