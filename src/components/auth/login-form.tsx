"use client";

import { LoaderCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { entrar } from "@/lib/auth/actions";
import type { FormState } from "@/lib/auth/schemas";
import { FormMessage } from "./form-message";

/** Lê ?next= e ?erro= da URL (precisa ficar dentro de <Suspense>). */
function UrlExtras() {
  const params = useSearchParams();
  const next = params.get("next") ?? "";
  const erro = params.get("erro");
  const confirmado = params.get("confirmado") === "1";
  return (
    <>
      <input type="hidden" name="next" value={next} />
      {erro === "confirmacao" && (
        <FormMessage tone="error">
          O link de confirmação é inválido, expirou ou já foi usado. Tente entrar; se não funcionar, cadastre-se de novo.
        </FormMessage>
      )}
      {confirmado && (
        <FormMessage tone="ok">E-mail confirmado! Agora entre com seu e-mail e senha.</FormMessage>
      )}
    </>
  );
}

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(entrar, {});

  return (
    <form action={action} className="space-y-4" noValidate>
      <Suspense fallback={null}>
        <UrlExtras />
      </Suspense>

      {state.message && <FormMessage tone={state.ok ? "ok" : "error"}>{state.message}</FormMessage>}

      <Field
        label="E-mail"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        placeholder="voce@email.com"
        defaultValue={state.values?.email}
        error={state.errors?.email}
        required
      />
      <Field
        label="Senha"
        name="senha"
        type="password"
        autoComplete="current-password"
        placeholder="••••••••"
        error={state.errors?.senha}
        required
      />

      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />}
        {pending ? "Entrando…" : "Entrar"}
      </Button>
    </form>
  );
}
