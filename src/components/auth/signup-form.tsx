"use client";

import { LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { cadastrar } from "@/lib/auth/actions";
import type { FormState } from "@/lib/auth/schemas";
import { cn } from "@/lib/cn";
import { FormMessage } from "./form-message";

export function SignupForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(cadastrar, {});

  if (state.ok) {
    return (
      <div className="space-y-4">
        <FormMessage tone="ok">{state.message}</FormMessage>
        <Link href="/entrar" className="block text-center text-sm font-semibold text-gold-400 hover:text-gold-300">
          Ir para o login
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4" noValidate>
      {state.message && <FormMessage tone="error">{state.message}</FormMessage>}

      <Field
        label="Nome completo"
        name="nome"
        autoComplete="name"
        placeholder="Como você quer ser chamado"
        defaultValue={state.values?.nome}
        error={state.errors?.nome}
        required
      />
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
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Senha"
          name="senha"
          type="password"
          autoComplete="new-password"
          hint="Mín. 8 caracteres, com letra e número."
          error={state.errors?.senha}
          required
        />
        <Field
          label="Confirmar senha"
          name="confirmarSenha"
          type="password"
          autoComplete="new-password"
          error={state.errors?.confirmarSenha}
          required
        />
      </div>

      <div>
        <label className="flex cursor-pointer items-start gap-3 text-sm text-ink-300">
          <input
            type="checkbox"
            name="termos"
            aria-invalid={state.errors?.termos ? true : undefined}
            aria-describedby={state.errors?.termos ? "termos-erro" : undefined}
            className={cn(
              "mt-0.5 h-4 w-4 shrink-0 rounded border-ink-600 bg-ink-900 accent-gold-500",
            )}
          />
          <span>
            Li e aceito as regras da plataforma, incluindo a validação das visualizações e as condições de
            pagamento das campanhas.
          </span>
        </label>
        {state.errors?.termos && (
          <p id="termos-erro" className="mt-1.5 text-xs text-danger-400">
            {state.errors.termos}
          </p>
        )}
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />}
        {pending ? "Criando conta…" : "Criar conta"}
      </Button>
    </form>
  );
}
