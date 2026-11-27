"use client";

import { Banknote, LoaderCircle } from "lucide-react";
import { startTransition, useActionState, useState } from "react";
import { FormMessage } from "@/components/auth/form-message";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { solicitarSaque, type SaqueState } from "@/lib/finance/actions";
import { TIPOS_CHAVE_PIX, type TipoChavePix } from "@/lib/finance/regras";
import { formatBRL } from "@/lib/format";

/**
 * Pedido de saque via Pix. O banco confere tudo de novo (mínimo, saldo, chave
 * e clique duplo); aqui só ajudamos a preencher certo.
 */
export function WithdrawForm({ disponivel, minimo, idem }: { disponivel: number; minimo: number; idem: string }) {
  const [state, action, pending] = useActionState<SaqueState, FormData>(solicitarSaque, {});
  const [tipo, setTipo] = useState<TipoChavePix>("cpf");
  const escolhido = TIPOS_CHAVE_PIX.find((t) => t.id === tipo) ?? TIPOS_CHAVE_PIX[0];

  return (
    <form
      // onSubmit: o React não apaga o que foi digitado se o servidor recusar.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="space-y-4"
    >
      <input type="hidden" name="idem" value={idem} />
      {state.message && <FormMessage tone={state.ok ? "ok" : "error"}>{state.message}</FormMessage>}

      <Field
        label="Valor do saque"
        name="valor"
        prefix="R$"
        inputMode="decimal"
        autoComplete="off"
        placeholder={(disponivel / 100).toFixed(2).replace(".", ",")}
        hint={`Mínimo ${formatBRL(minimo)} · disponível ${formatBRL(disponivel)}`}
        error={state.errors?.valor}
        required
      />

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink-200">Tipo da chave Pix</legend>
        <div className="flex flex-wrap gap-2">
          {TIPOS_CHAVE_PIX.map((t) => (
            <label
              key={t.id}
              className={cn(
                "cursor-pointer rounded-full border px-3 py-1.5 text-sm transition-colors",
                tipo === t.id ? "border-gold-500 bg-gold-900/50 text-gold-200" : "border-ink-700 text-ink-300 hover:border-ink-600",
              )}
            >
              <input
                type="radio"
                name="tipo"
                value={t.id}
                checked={tipo === t.id}
                onChange={() => setTipo(t.id)}
                className="sr-only"
              />
              {t.label}
            </label>
          ))}
        </div>
        {state.errors?.tipo && <p className="mt-1.5 text-xs text-danger-400">{state.errors.tipo}</p>}
      </fieldset>

      <Field
        label={`Chave Pix (${escolhido.label})`}
        name="chave"
        placeholder={escolhido.placeholder}
        autoComplete="off"
        inputMode={tipo === "cpf" || tipo === "cnpj" || tipo === "telefone" ? "numeric" : tipo === "email" ? "email" : "text"}
        hint="A chave precisa estar no SEU nome. Confira antes de enviar."
        error={state.errors?.chave}
        maxLength={140}
        required
      />

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <Banknote aria-hidden className="h-4 w-4" />}
        {pending ? "Enviando…" : "Pedir saque"}
      </Button>
    </form>
  );
}
