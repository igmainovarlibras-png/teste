import { ClipboardCheck, Eye, Scale } from "lucide-react";
import { ConfirmAction } from "@/components/admin/confirm-action";
import { Field } from "@/components/ui/field";
import { formatDataHoraBR } from "@/lib/dates";
import { formatNumber } from "@/lib/format";
import { informarVisualizacoes } from "@/lib/views/actions";
import { registrarVisualizacoes, resolverDivergencia } from "@/lib/views/admin-actions";
import type { BasePagavel } from "@/lib/views/base";

/** Editor: informar as visualizações da própria publicação (não contam como válidas). */
export function InformarViewsButton({ id, titulo }: { id: string; titulo: string }) {
  return (
    <ConfirmAction
      action={informarVisualizacoes}
      campos={{ id }}
      label="Informar visualizações"
      icon={<Eye aria-hidden className="h-3.5 w-3.5" />}
      variant="secondary"
      size="sm"
      titulo="Informar visualizações"
      descricao={
        <>
          Quantas visualizações <strong className="text-ink-100">{titulo}</strong> tem agora? Esse número ajuda a equipe a
          conferir, mas <strong className="text-ink-100">não gera ganho</strong>: só as visualizações verificadas valem.
        </>
      }
      extra={
        <>
          <Field
            id={`views-${id}`}
            label="Visualizações que aparecem no post"
            name="views"
            inputMode="numeric"
            placeholder="Ex.: 12.500"
            autoComplete="off"
            required
          />
          <div className="space-y-1.5">
            <label htmlFor={`print-${id}`} className="block text-sm font-medium text-ink-200">
              Print da publicação (opcional)
            </label>
            <input
              id={`print-${id}`}
              name="comprovante"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-describedby={`print-${id}-dica`}
              className="block w-full text-sm text-ink-300 file:mr-3 file:rounded-lg file:border file:border-ink-600 file:bg-ink-800 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-ink-100 hover:file:border-gold-600"
            />
            <p id={`print-${id}-dica`} className="text-xs text-ink-400">
              JPG, PNG ou WEBP de até 5 MB, mostrando as visualizações. Só a equipe e você conseguem abrir.
            </p>
          </div>
        </>
      }
      campoTexto={{ name: "nota", label: "Observação (opcional)", placeholder: "Ex.: número visto no app às 10h", opcional: true }}
      confirmar="Enviar"
    />
  );
}

/** Admin: registrar visualizações conferidas (só publicação aprovada). */
export function RegistrarViewsButton({
  id,
  titulo,
  informadas,
  comprovanteUrl = null,
}: {
  id: string;
  titulo: string;
  informadas: number | null;
  /** Último print enviado pelo editor (evidência para a conferência). */
  comprovanteUrl?: string | null;
}) {
  return (
    <ConfirmAction
      action={registrarVisualizacoes}
      campos={{ id }}
      label="Registrar conferência"
      icon={<ClipboardCheck aria-hidden className="h-3.5 w-3.5" />}
      variant="primary"
      size="sm"
      titulo="Registrar visualizações conferidas"
      descricao={
        <>
          Abra o post de <strong className="text-ink-100">{titulo}</strong> e anote o que você vê.
          {informadas !== null && <> O editor informou {formatNumber(informadas)}.</>} Isso fica no histórico permanente e
          não gera ganho agora.
          {comprovanteUrl && (
            <a
              href={comprovanteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 block font-semibold text-gold-400 hover:text-gold-300"
            >
              Abrir o print enviado pelo editor ↗
            </a>
          )}
        </>
      }
      extra={
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id={`total-${id}`}
            label="Total de visualizações"
            name="total"
            inputMode="numeric"
            placeholder="Ex.: 12.500"
            autoComplete="off"
            required
          />
          <Field
            id={`validas-${id}`}
            label="Válidas (opcional)"
            name="validas"
            inputMode="numeric"
            placeholder="Igual ao total"
            hint="Desconte views suspeitas, se houver."
            autoComplete="off"
          />
        </div>
      }
      campoTexto={{
        name: "nota",
        label: "Como você conferiu? (obrigatório)",
        placeholder: "Ex.: contagem vista no post em 09/11 às 14h; descontei 300 views suspeitas.",
      }}
      confirmar="Registrar"
    />
  );
}

/** Admin: escolher qual leitura vale quando manual e API não batem (nunca soma). */
export function ResolverDivergenciaButton({ id, titulo, base }: { id: string; titulo: string; base: BasePagavel }) {
  if (base.situacao !== "divergente" || base.manualLeitura === null || base.apiLeitura === null) return null;
  const opcoes = [
    { leitura: base.manualLeitura, rotulo: "Conferência manual", views: base.manualViews, em: base.manualEm },
    { leitura: base.apiLeitura, rotulo: "API oficial", views: base.apiViews, em: base.apiEm },
  ];
  return (
    <ConfirmAction
      action={resolverDivergencia}
      campos={{ id }}
      label="Resolver divergência"
      icon={<Scale aria-hidden className="h-3.5 w-3.5" />}
      variant="primary"
      size="sm"
      titulo="Resolver divergência"
      descricao={
        <>
          As fontes de <strong className="text-ink-100">{titulo}</strong> não batem. Escolha <strong className="text-ink-100">uma</strong>{" "}
          leitura para valer (os números nunca são somados). A decisão fica no histórico e não pode ser apagada.
        </>
      }
      extra={
        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-sm font-medium text-ink-200">Qual leitura vale?</legend>
          {opcoes.map((o, i) => (
            <label
              key={o.leitura}
              className="flex cursor-pointer items-start gap-3 rounded-xl border border-ink-700 bg-ink-900 px-3.5 py-2.5 has-[:checked]:border-gold-600"
            >
              <input type="radio" name="leitura" value={o.leitura} required defaultChecked={i === 0} className="mt-1 accent-gold-500" />
              <span className="text-sm">
                <span className="block font-semibold text-ink-100">{o.rotulo}</span>
                <span className="tabular text-ink-200">{o.views === null ? "—" : `${formatNumber(o.views)} válidas`}</span>
                {o.em && <span className="block text-xs text-ink-400">{formatDataHoraBR(o.em)}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      }
      campoTexto={{
        name: "justificativa",
        label: "Por que esta leitura vale? (obrigatório)",
        placeholder: "Ex.: conferi o post de novo às 15h; a API ainda não tinha atualizado a contagem.",
      }}
      confirmar="Salvar decisão"
    />
  );
}
