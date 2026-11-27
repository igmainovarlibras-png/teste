"use client";

import { Calculator, LoaderCircle, Lock, Save } from "lucide-react";
import { useActionState, useState } from "react";
import { FormMessage } from "@/components/auth/form-message";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, TextAreaField } from "@/components/ui/field";
import { salvarCampanha, type CampanhaFormState } from "@/lib/campaigns/admin-actions";
import {
  LIMITE_TEXTO,
  REDES,
  parseCentavos,
  parseInteiro,
  type ErrosCampanha,
  type Trava,
  type ValoresCampanha,
} from "@/lib/campaigns/form";
import { cn } from "@/lib/cn";
import { REDE_LABEL } from "@/lib/demo/shared";
import { formatBRL, formatNumber } from "@/lib/format";

type Props = {
  /** Sem id = nova campanha (vira rascunho). */
  campanhaId?: string;
  inicial: ValoresCampanha;
  trava?: Trava;
};

/**
 * Formulário de criar/editar campanha.
 * A validação que vale é a do servidor; aqui só mostramos os erros
 * e uma prévia de quanto o editor recebe.
 */
export function CampaignForm({ campanhaId, inicial, trava = "nenhuma" }: Props) {
  const [state, action, pending] = useActionState<CampanhaFormState, FormData>(salvarCampanha, {});

  return (
    <form action={action} noValidate className="space-y-6">
      {campanhaId && <input type="hidden" name="id" value={campanhaId} />}
      {state.message && <FormMessage tone={state.ok ? "ok" : "error"}>{state.message}</FormMessage>}

      {/* key: depois de cada envio os campos mostram o que foi salvo/digitado */}
      <Campos
        key={state.tentativa ?? 0}
        valores={state.values ?? inicial}
        erros={state.errors ?? {}}
        trava={trava}
      />

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-ink-400">
          {campanhaId
            ? "As mudanças valem na hora para quem vê a campanha."
            : "A campanha é salva como rascunho: só você vê. Depois você adiciona capa e vídeos e publica."}
        </p>
        <Button type="submit" size="lg" disabled={pending} className="sm:min-w-52">
          {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <Save aria-hidden className="h-4 w-4" />}
          {pending ? "Salvando…" : campanhaId ? "Salvar alterações" : "Salvar rascunho"}
        </Button>
      </div>
    </form>
  );
}

function Campos({
  valores,
  erros,
  trava,
}: {
  valores: ValoresCampanha;
  erros: ErrosCampanha;
  trava: Trava;
}) {
  // Só para a prévia ao vivo; o valor enviado é o do próprio campo.
  const [valor, setValor] = useState(valores.valor);
  const [views, setViews] = useState(valores.viewsPorLote);

  const travaPagamento = trava !== "nenhuma";
  const travaTudo = trava === "encerrada";

  return (
    <>
      {trava !== "nenhuma" && (
        <p className="flex items-start gap-2 rounded-xl border border-gold-700/40 bg-gold-900/40 px-3.5 py-3 text-sm text-gold-200">
          <Lock aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          {trava === "encerrada"
            ? "Campanha encerrada: só nome, descrição, regras e requisitos ainda podem ser ajustados."
            : "Já há editores participando: valor, views, meta mínima, limite por editor, redes e início ficaram travados. Quem entrou aceitou essas condições."}
        </p>
      )}

      <Card>
        <CardHeader title="Informações" description="O que os editores leem antes de participar." />
        <div className="space-y-4">
          <Field label="Nome da campanha" name="nome" defaultValue={valores.nome} error={erros.nome} maxLength={120} required />
          <TextAreaField
            label="Descrição"
            name="descricao"
            defaultValue={valores.descricao}
            error={erros.descricao}
            hint="Explique o conteúdo e o que rende mais views."
            maxLength={LIMITE_TEXTO.descricao}
          />
          <div className="grid gap-4 lg:grid-cols-2">
            <TextAreaField
              label="Regras"
              name="regras"
              defaultValue={valores.regras}
              error={erros.regras}
              hint="Ex.: usar o áudio original, manter a marca d'água."
              maxLength={LIMITE_TEXTO.regras}
              rows={5}
            />
            <TextAreaField
              label="Requisitos"
              name="requisitos"
              defaultValue={valores.requisitos}
              error={erros.requisitos}
              hint="Ex.: vídeo vertical 9:16, entre 15 e 90 segundos."
              maxLength={LIMITE_TEXTO.requisitos}
              rows={5}
            />
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Redes sociais aceitas" description="Publicações só contam nas redes marcadas." />
        <fieldset aria-describedby={erros.redes ? "redes-erro" : undefined}>
          <legend className="sr-only">Redes sociais aceitas</legend>
          <div className="flex flex-wrap gap-2">
            {REDES.map((rede) => {
              const marcada = valores.redes.includes(rede);
              return (
                <label
                  key={rede}
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 rounded-xl border border-ink-700 bg-ink-900 px-4 py-2.5 text-sm font-medium transition-colors",
                    "hover:border-ink-600 has-[:checked]:border-gold-500 has-[:checked]:bg-gold-900/50 has-[:checked]:text-gold-200",
                    travaPagamento && "cursor-not-allowed opacity-70",
                  )}
                >
                  <input
                    type="checkbox"
                    name={travaPagamento ? undefined : "redes"}
                    value={rede}
                    defaultChecked={marcada}
                    disabled={travaPagamento}
                    className="h-4 w-4 accent-gold-500"
                  />
                  {REDE_LABEL[rede]}
                  {/* campo travado: o valor atual segue no envio */}
                  {travaPagamento && marcada && <input type="hidden" name="redes" value={rede} />}
                </label>
              );
            })}
          </div>
          {erros.redes && (
            <p id="redes-erro" className="mt-2 text-xs text-danger-400">
              {erros.redes}
            </p>
          )}
        </fieldset>
      </Card>

      <Card>
        <CardHeader
          title="Remuneração"
          description="Pagamento proporcional: todos que cumprem os requisitos recebem — o ranking é só incentivo."
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field
            label="Valor pago"
            name="valor"
            prefix="R$"
            inputMode="decimal"
            placeholder="10,00"
            defaultValue={valores.valor}
            onChange={(e) => setValor(e.target.value)}
            error={erros.valor}
            readOnly={travaPagamento}
            required
          />
          <Field
            label="A cada quantas views válidas"
            name="viewsPorLote"
            inputMode="numeric"
            placeholder="10.000"
            defaultValue={valores.viewsPorLote}
            onChange={(e) => setViews(e.target.value)}
            error={erros.viewsPorLote}
            readOnly={travaPagamento}
            required
          />
          <Field
            label="Meta mínima de views"
            name="metaMinima"
            inputMode="numeric"
            placeholder="0"
            defaultValue={valores.metaMinima}
            error={erros.metaMinima}
            hint="Abaixo disso a publicação não recebe. Use 0 para não exigir."
            readOnly={travaPagamento}
          />
        </div>
        <Previa valor={valor} views={views} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Orçamento" description="O banco nunca deixa os ganhos passarem do orçamento." />
          <div className="space-y-4">
            <Field
              label="Orçamento máximo da campanha"
              name="orcamento"
              prefix="R$"
              inputMode="decimal"
              placeholder="5.000,00"
              defaultValue={valores.orcamento}
              error={erros.orcamento}
              readOnly={travaTudo}
              required
            />
            <Field
              label="Limite de pagamento por editor (opcional)"
              name="limite"
              prefix="R$"
              inputMode="decimal"
              placeholder="Sem limite"
              defaultValue={valores.limite}
              error={erros.limite}
              hint="O máximo que um mesmo editor pode receber nesta campanha."
              readOnly={travaPagamento}
            />
          </div>
        </Card>

        <Card>
          <CardHeader title="Período" description="Horário de Brasília. A campanha vale o dia inteiro do encerramento." />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Data de início"
              name="inicio"
              type="date"
              defaultValue={valores.inicio}
              error={erros.inicio}
              readOnly={travaPagamento}
              required
            />
            <Field
              label="Data de encerramento"
              name="fim"
              type="date"
              defaultValue={valores.fim}
              error={erros.fim}
              readOnly={travaTudo}
              required
            />
          </div>
        </Card>
      </div>
    </>
  );
}

/** "R$ 10,00 a cada 10.000 views → 25.000 views = R$ 25,00" */
function Previa({ valor, views }: { valor: string; views: string }) {
  const centavos = parseCentavos(valor);
  const lote = parseInteiro(views);
  if (!centavos || !lote) return null;
  const exemplo = Math.round(lote * 2.5);
  const ganho = Math.floor((exemplo * centavos) / lote);
  return (
    <p className="mt-4 flex items-start gap-2 rounded-xl border border-ink-700 bg-ink-900 px-3.5 py-3 text-sm text-ink-300">
      <Calculator aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
      <span>
        {formatBRL(centavos)} a cada {formatNumber(lote)} views válidas. Exemplo: uma publicação com{" "}
        <strong className="text-ink-100">{formatNumber(exemplo)} views</strong> válidas rende{" "}
        <strong className="text-gold-300">{formatBRL(ganho)}</strong>.
      </span>
    </p>
  );
}
