"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

/** Copia um texto (ex.: chave Pix) para a área de transferência. */
export function CopyButton({ texto, rotulo = "Copiar" }: { texto: string; rotulo?: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setCopiado(true);
          setTimeout(() => setCopiado(false), 2000);
        } catch {
          setCopiado(false);
        }
      }}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink-700 px-2.5 text-xs font-semibold text-ink-300 hover:border-ink-600 hover:text-ink-100"
    >
      {copiado ? <Check aria-hidden className="h-3.5 w-3.5 text-ok-400" /> : <Copy aria-hidden className="h-3.5 w-3.5" />}
      <span aria-live="polite">{copiado ? "Copiado" : rotulo}</span>
    </button>
  );
}
