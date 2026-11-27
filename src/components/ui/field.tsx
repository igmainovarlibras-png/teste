import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const controle = cn(
  "w-full rounded-xl border bg-ink-900 px-3.5 text-[16px] text-ink-100 placeholder:text-ink-500 transition-colors sm:text-sm",
  "focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/25",
  "read-only:cursor-not-allowed read-only:bg-ink-850 read-only:text-ink-400",
);

function idsDoCampo(name: string, id: string | undefined, error?: string, hint?: string) {
  const inputId = id ?? `campo-${name}`;
  const describedBy = error ? `${inputId}-erro` : hint ? `${inputId}-dica` : undefined;
  return { inputId, describedBy };
}

function Ajuda({ inputId, error, hint }: { inputId: string; error?: string; hint?: string }) {
  if (error) {
    return (
      <p id={`${inputId}-erro`} className="text-xs text-danger-400">
        {error}
      </p>
    );
  }
  if (hint) {
    return (
      <p id={`${inputId}-dica`} className="text-xs text-ink-400">
        {hint}
      </p>
    );
  }
  return null;
}

type FieldProps = ComponentProps<"input"> & {
  label: string;
  name: string;
  error?: string;
  hint?: string;
  /** Texto fixo antes do valor (ex.: "R$"). */
  prefix?: string;
};

/** Campo de formulário com rótulo, dica e mensagem de erro acessíveis. */
export function Field({ label, name, error, hint, prefix, className, id, ...props }: FieldProps) {
  const { inputId, describedBy } = idsDoCampo(name, id, error, hint);

  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={inputId} className="block text-sm font-medium text-ink-200">
        {label}
      </label>
      <div className="relative">
        {prefix && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm text-ink-400"
          >
            {prefix}
          </span>
        )}
        <input
          id={inputId}
          name={name}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            controle,
            "h-11",
            prefix && "pl-10",
            error ? "border-danger-400/70" : "border-ink-700 hover:border-ink-600",
          )}
          {...props}
        />
      </div>
      <Ajuda inputId={inputId} error={error} hint={hint} />
    </div>
  );
}

type TextAreaFieldProps = ComponentProps<"textarea"> & {
  label: string;
  name: string;
  error?: string;
  hint?: string;
};

/** Caixa de texto longo (descrição, regras…) no mesmo padrão do Field. */
export function TextAreaField({ label, name, error, hint, className, id, rows = 4, ...props }: TextAreaFieldProps) {
  const { inputId, describedBy } = idsDoCampo(name, id, error, hint);

  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={inputId} className="block text-sm font-medium text-ink-200">
        {label}
      </label>
      <textarea
        id={inputId}
        name={name}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          controle,
          "resize-y py-2.5 leading-relaxed",
          error ? "border-danger-400/70" : "border-ink-700 hover:border-ink-600",
        )}
        {...props}
      />
      <Ajuda inputId={inputId} error={error} hint={hint} />
    </div>
  );
}
