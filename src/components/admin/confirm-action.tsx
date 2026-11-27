"use client";

import { LoaderCircle, TriangleAlert, X } from "lucide-react";
import { startTransition, useActionState, useEffect, useId, useRef, type ReactNode } from "react";
import { FormMessage } from "@/components/auth/form-message";
import { Button } from "@/components/ui/button";
import { TextAreaField } from "@/components/ui/field";
import type { AcaoState } from "@/lib/acao";
import { cn } from "@/lib/cn";

type Props = {
  /** Ação do servidor (ela mesma confere se é admin). */
  action: (prev: AcaoState, fd: FormData) => Promise<AcaoState>;
  /** Campos enviados junto (ex.: { id, acao }). */
  campos: Record<string, string>;
  label: string;
  icon?: ReactNode;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md";
  titulo: string;
  descricao: ReactNode;
  confirmar: string;
  perigo?: boolean;
  className?: string;
  /** Campo de texto dentro da janela (ex.: motivo do cancelamento). */
  campoTexto?: { name: string; label: string; placeholder?: string; maxLength?: number; opcional?: boolean };
  /** Outros campos dentro da janela (ex.: números de visualizações). */
  extra?: ReactNode;
};

/** Botão que pede confirmação numa janela antes de executar a ação. */
export function ConfirmAction({
  action,
  campos,
  label,
  icon,
  variant = "secondary",
  size = "md",
  titulo,
  descricao,
  confirmar,
  perigo = false,
  className,
  campoTexto,
  extra,
}: Props) {
  const [state, formAction, pending] = useActionState<AcaoState, FormData>(action, {});
  const ref = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const tituloId = useId();

  // Deu certo → limpa e fecha a janela (a página já volta atualizada pelo servidor).
  useEffect(() => {
    if (state.ok && state.tentativa) {
      formRef.current?.reset();
      ref.current?.close();
    }
  }, [state.ok, state.tentativa]);

  return (
    <div className={cn("inline-flex flex-col", className)}>
      <Button variant={variant} size={size} onClick={() => ref.current?.showModal()}>
        {icon}
        {label}
      </Button>
      {state.ok && state.message && <p className="mt-1.5 text-xs text-ok-400">{state.message}</p>}

      <dialog
        ref={ref}
        aria-labelledby={tituloId}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-ink-700 bg-ink-850 p-0 text-ink-100 shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
        onClick={(e) => {
          if (e.target === ref.current && !pending) ref.current?.close();
        }}
      >
        {/* onSubmit (e não `action`) para o React NÃO apagar o que foi digitado quando o servidor recusa. */}
        <form
          ref={formRef}
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            startTransition(() => formAction(fd));
          }}
          className="p-5 sm:p-6"
        >
          {Object.entries(campos).map(([nome, valor]) => (
            <input key={nome} type="hidden" name={nome} value={valor} />
          ))}
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              {perigo && (
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-danger-400/40 bg-danger-900 text-danger-400">
                  <TriangleAlert aria-hidden className="h-4 w-4" />
                </span>
              )}
              <h2 id={tituloId} className="font-display text-lg font-bold">
                {titulo}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => ref.current?.close()}
              disabled={pending}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-400 hover:bg-ink-800 hover:text-ink-100"
              aria-label="Fechar"
            >
              <X aria-hidden className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 text-sm leading-relaxed text-ink-300">{descricao}</div>

          {extra && <div className="mt-4 space-y-4">{extra}</div>}

          {campoTexto && (
            <TextAreaField
              className="mt-4"
              id={`${tituloId}-${campoTexto.name}`}
              name={campoTexto.name}
              label={campoTexto.label}
              placeholder={campoTexto.placeholder}
              maxLength={campoTexto.maxLength ?? 500}
              rows={3}
              required={!campoTexto.opcional}
            />
          )}

          {!state.ok && state.message && (
            <div className="mt-4">
              <FormMessage tone="error">{state.message}</FormMessage>
            </div>
          )}

          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => ref.current?.close()} disabled={pending}>
              Cancelar
            </Button>
            <Button type="submit" variant={perigo ? "danger" : "primary"} disabled={pending}>
              {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />}
              {pending ? "Aguarde…" : confirmar}
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
