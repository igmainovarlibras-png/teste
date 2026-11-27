"use client";

import { LoaderCircle, Scale } from "lucide-react";
import { startTransition, useActionState, useState } from "react";
import { FormMessage } from "@/components/auth/form-message";
import { Button } from "@/components/ui/button";
import { Field, TextAreaField } from "@/components/ui/field";
import type { AcaoState } from "@/lib/acao";
import { cn } from "@/lib/cn";
import { ajustarSaldo } from "@/lib/finance/admin-actions";
import { formatBRL } from "@/lib/format";

type Editor = { id: string; nome: string; disponivel: number };

/** Ajuste manual do saldo disponível (soma ou desconta), sempre justificado e no extrato. */
export function AdjustBalanceForm({ editores, chave, inicial }: { editores: Editor[]; chave: string; inicial?: string }) {
  const [state, action, pending] = useActionState<AcaoState, FormData>(ajustarSaldo, {});
  const [editor, setEditor] = useState(inicial && editores.some((e) => e.id === inicial) ? inicial : "");
  const [sinal, setSinal] = useState<"credito" | "debito">("credito");
  const atual = editores.find((e) => e.id === editor);

  if (editores.length === 0) return <p className="text-sm text-ink-400">Nenhum editor cadastrado ainda.</p>;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="space-y-4"
    >
      <input type="hidden" name="chave" value={chave} />
      {state.message && <FormMessage tone={state.ok ? "ok" : "error"}>{state.message}</FormMessage>}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="ajuste-editor" className="block text-sm font-medium text-ink-200">
            Editor
          </label>
          <select
            id="ajuste-editor"
            name="editor"
            value={editor}
            onChange={(e) => setEditor(e.target.value)}
            required
            className="h-11 w-full rounded-xl border border-ink-700 bg-ink-900 px-3 text-[16px] text-ink-100 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/25 sm:text-sm"
          >
            <option value="">Escolha…</option>
            {editores.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome} — saldo {formatBRL(e.disponivel)}
              </option>
            ))}
          </select>
          {atual && <p className="text-xs text-ink-400">Saldo disponível agora: {formatBRL(atual.disponivel)}</p>}
        </div>

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-ink-200">Tipo de ajuste</legend>
          <div className="flex gap-2">
            {(
              [
                ["credito", "Somar ao saldo"],
                ["debito", "Descontar do saldo"],
              ] as const
            ).map(([id, label]) => (
              <label
                key={id}
                className={cn(
                  "flex h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border px-3 text-sm transition-colors",
                  sinal === id ? "border-gold-500 bg-gold-900/50 text-gold-200" : "border-ink-700 text-ink-300 hover:border-ink-600",
                )}
              >
                <input type="radio" name="sinal" value={id} checked={sinal === id} onChange={() => setSinal(id)} className="sr-only" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <Field label="Valor" name="valor" prefix="R$" inputMode="decimal" placeholder="0,00" autoComplete="off" required />
      <TextAreaField
        label="Motivo (o editor vai ver no extrato)"
        name="motivo"
        rows={2}
        maxLength={500}
        placeholder="Ex.: correção — a rede removeu 3.000 views da publicação X depois do pagamento."
        required
      />
      <p className="text-xs text-ink-400">O saldo nunca fica negativo. O ajuste não pode ser apagado depois.</p>
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <Scale aria-hidden className="h-4 w-4" />}
        {pending ? "Registrando…" : "Registrar ajuste"}
      </Button>
    </form>
  );
}
