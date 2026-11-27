"use client";

import { BadgeCheck, LoaderCircle, XCircle } from "lucide-react";
import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { ConfirmAction } from "@/components/admin/confirm-action";
import { FormMessage } from "@/components/auth/form-message";
import { Button } from "@/components/ui/button";
import type { AcaoState } from "@/lib/acao";
import { formatDataHoraBR } from "@/lib/dates";
import type { GanhoAdmin } from "@/lib/finance/admin";
import { aprovarGanhos, cancelarGanho } from "@/lib/finance/admin-actions";
import { ROTULO_LIMITE } from "@/lib/finance/regras";
import { formatBRL, formatNumber } from "@/lib/format";

/**
 * Ganhos PENDENTES: o admin marca e aprova (vira crédito no saldo do editor)
 * ou cancela um a um com motivo (o valor volta para o orçamento).
 */
export function PendingEarnings({ itens }: { itens: GanhoAdmin[] }) {
  const [state, action, pending] = useActionState<AcaoState, FormData>(aprovarGanhos, {});
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  // Itens que sumiram da lista (já aprovados) deixam de contar sozinhos.
  const selecionados = itens.filter((g) => marcados.has(g.id));
  const total = selecionados.reduce((s, g) => s + g.valor, 0);
  const todos = itens.length > 0 && selecionados.length === itens.length;

  const alternar = (id: string) =>
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => action(fd));
        }}
        className="sticky top-0 z-10 mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink-700 bg-ink-850/95 px-4 py-3 backdrop-blur"
      >
        {selecionados.map((g) => (
          <input key={g.id} type="hidden" name="ids" value={g.id} />
        ))}
        <p className="text-sm text-ink-300">
          <strong className="text-ink-100">{selecionados.length}</strong> selecionado(s) ·{" "}
          <strong className="tabular text-gold-300">{formatBRL(total)}</strong>
        </p>
        <Button type="submit" size="sm" disabled={pending || selecionados.length === 0}>
          {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <BadgeCheck aria-hidden className="h-4 w-4" />}
          {pending ? "Aprovando…" : "Aprovar selecionados"}
        </Button>
        {state.message && (
          <div className="w-full">
            <FormMessage tone={state.ok ? "ok" : "error"}>{state.message}</FormMessage>
          </div>
        )}
      </form>

      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="border-b border-ink-700 text-xs uppercase tracking-wider text-ink-400">
            <tr>
              <th scope="col" className="w-10 px-3 py-3">
                <input
                  type="checkbox"
                  aria-label="Selecionar todos"
                  checked={todos}
                  onChange={() => setMarcados(todos ? new Set() : new Set(itens.map((g) => g.id)))}
                  className="h-4 w-4 accent-gold-500"
                />
              </th>
              <th scope="col" className="px-3 py-3 font-medium">Publicação</th>
              <th scope="col" className="px-3 py-3 font-medium">Editor</th>
              <th scope="col" className="px-3 py-3 text-right font-medium">Views pagas</th>
              <th scope="col" className="px-3 py-3 text-right font-medium">Valor</th>
              <th scope="col" className="px-3 py-3 font-medium">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-700/60">
            {itens.map((g) => (
              <tr key={g.id} className="align-top hover:bg-ink-800/40">
                <td className="px-3 py-3">
                  <input
                    type="checkbox"
                    aria-label={`Selecionar ${g.titulo}`}
                    checked={marcados.has(g.id)}
                    onChange={() => alternar(g.id)}
                    className="h-4 w-4 accent-gold-500"
                  />
                </td>
                <td className="px-3 py-3">
                  <Link href={`/admin/validacao/${g.publicacaoId}#visualizacoes`} className="font-medium text-ink-100 hover:text-gold-300">
                    {g.titulo}
                  </Link>
                  <p className="text-xs text-ink-400">{g.campanha}</p>
                  <p className="text-xs text-ink-500">Calculado em {formatDataHoraBR(g.criadoEm)}</p>
                </td>
                <td className="px-3 py-3 text-ink-200">{g.editor}</td>
                <td className="whitespace-nowrap px-3 py-3 text-right tabular text-ink-300">
                  {formatNumber(g.viewsDe)} → {formatNumber(g.viewsAte)}
                  {g.limitadoPor && <p className="text-xs text-info-400">{ROTULO_LIMITE[g.limitadoPor] ?? g.limitadoPor}</p>}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular text-gold-300">{formatBRL(g.valor)}</td>
                <td className="px-3 py-3">
                  <ConfirmAction
                    action={cancelarGanho}
                    campos={{ id: g.id }}
                    label="Cancelar"
                    icon={<XCircle aria-hidden className="h-3.5 w-3.5" />}
                    variant="ghost"
                    size="sm"
                    perigo
                    titulo="Cancelar este ganho?"
                    descricao={
                      <>
                        {formatBRL(g.valor)} de <strong className="text-ink-100">{g.editor}</strong> volta para o orçamento da
                        campanha. Ele só será calculado de novo depois de uma nova conferência de views. Para não pagar nunca,
                        invalide a publicação depois de cancelar.
                      </>
                    }
                    campoTexto={{ name: "motivo", label: "Motivo (o editor vai ver)", placeholder: "Ex.: views suspeitas, vamos conferir de novo." }}
                    confirmar="Cancelar ganho"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
