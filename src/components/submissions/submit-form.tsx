"use client";

import { LoaderCircle, Send } from "lucide-react";
import { useActionState, useState } from "react";
import { FormMessage } from "@/components/auth/form-message";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { REDE_LABEL } from "@/lib/demo/shared";
import { enviarPublicacao, type EnviarState } from "@/lib/submissions/actions";
import type { CampanhaEnvio } from "@/lib/submissions/data";
import type { RedeSocial } from "@/lib/submissions/links";

const EXEMPLO: Record<RedeSocial, string> = {
  tiktok: "https://www.tiktok.com/@seuperfil/video/…",
  instagram: "https://www.instagram.com/reel/…",
  youtube: "https://www.youtube.com/shorts/…",
};

/**
 * Formulário "Enviar publicação". Quem decide é o servidor (e o banco):
 * participação, campanha aberta, rede aceita e link válido.
 */
export function SubmitForm({ campanhas }: { campanhas: CampanhaEnvio[] }) {
  const [state, action, pending] = useActionState<EnviarState, FormData>(enviarPublicacao, {});
  const primeiraAberta = campanhas.find((c) => !c.motivoFechada) ?? campanhas[0];

  return (
    <form action={action} noValidate className="space-y-5">
      {state.message && (
        <FormMessage tone={state.status === "ok" ? "ok" : "error"}>{state.message}</FormMessage>
      )}
      {/* key: depois de cada envio, os campos mostram o que foi digitado (erro) ou ficam limpos (sucesso) */}
      <Campos
        key={state.tentativa ?? 0}
        campanhas={campanhas}
        valores={state.values}
        erros={state.errors ?? {}}
        campanhaInicial={state.values?.campanha || primeiraAberta?.id || ""}
      />
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-ink-400">
          Depois de enviada, a publicação passa pela análise da equipe. Aprovar não gera ganho na hora: os ganhos dependem
          das visualizações verificadas.
        </p>
        <Button type="submit" size="lg" disabled={pending} className="shrink-0 sm:min-w-48">
          {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <Send aria-hidden className="h-4 w-4" />}
          {pending ? "Enviando…" : "Enviar para análise"}
        </Button>
      </div>
    </form>
  );
}

function Campos({
  campanhas,
  valores,
  erros,
  campanhaInicial,
}: {
  campanhas: CampanhaEnvio[];
  valores?: EnviarState["values"];
  erros: NonNullable<EnviarState["errors"]>;
  campanhaInicial: string;
}) {
  const [campanhaId, setCampanhaId] = useState(campanhaInicial);
  const campanha = campanhas.find((c) => c.id === campanhaId);
  const redes = campanha?.redes ?? [];
  const [rede, setRede] = useState<string>(
    valores?.rede && redes.includes(valores.rede as RedeSocial) ? valores.rede : (redes[0] ?? ""),
  );
  const redeValida = redes.includes(rede as RedeSocial) ? (rede as RedeSocial) : redes[0];

  return (
    <>
      <div className="space-y-1.5">
        <label htmlFor="campo-campanha" className="block text-sm font-medium text-ink-200">
          Campanha
        </label>
        <select
          id="campo-campanha"
          name="campanha"
          value={campanhaId}
          onChange={(e) => {
            setCampanhaId(e.target.value);
            setRede(campanhas.find((c) => c.id === e.target.value)?.redes[0] ?? "");
          }}
          aria-invalid={erros.campanha ? true : undefined}
          aria-describedby={erros.campanha ? "campanha-erro" : campanha?.motivoFechada ? "campanha-aviso" : undefined}
          className={cn(
            "h-11 w-full rounded-xl border bg-ink-900 px-3 text-[16px] text-ink-100 sm:text-sm",
            "focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/25",
            erros.campanha ? "border-danger-400/70" : "border-ink-700",
          )}
        >
          {campanhas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
              {c.motivoFechada ? " — não recebe envios agora" : ""}
            </option>
          ))}
        </select>
        {erros.campanha ? (
          <p id="campanha-erro" className="text-xs text-danger-400">
            {erros.campanha}
          </p>
        ) : campanha?.motivoFechada ? (
          <p id="campanha-aviso" className="text-xs text-warn-400">
            {campanha.motivoFechada}
          </p>
        ) : null}
      </div>

      <fieldset aria-describedby={erros.rede ? "rede-erro" : undefined}>
        <legend className="mb-1.5 text-sm font-medium text-ink-200">Rede social</legend>
        <div className="flex flex-wrap gap-2">
          {redes.map((r) => (
            <label
              key={r}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors",
                redeValida === r ? "border-gold-500 bg-gold-900/50 text-gold-200" : "border-ink-700 bg-ink-900 hover:border-ink-600",
              )}
            >
              <input
                type="radio"
                name="rede"
                value={r}
                checked={redeValida === r}
                onChange={() => setRede(r)}
                className="h-4 w-4 accent-gold-500"
              />
              {REDE_LABEL[r]}
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-ink-400">Só aparecem as redes que esta campanha aceita.</p>
        {erros.rede && (
          <p id="rede-erro" className="mt-1 text-xs text-danger-400">
            {erros.rede}
          </p>
        )}
      </fieldset>

      <div className="grid gap-4 md:grid-cols-2">
        <Field
          label="Título ou identificação do vídeo"
          name="titulo"
          placeholder="Ex.: Resposta épica do episódio 2"
          defaultValue={valores?.titulo}
          error={erros.titulo}
          maxLength={150}
          required
        />
        <Field
          label="Link da publicação"
          name="link"
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder={redeValida ? EXEMPLO[redeValida] : "https://…"}
          defaultValue={valores?.link}
          error={erros.link}
          hint="Cole o link do vídeo já publicado (não do perfil)."
          maxLength={500}
          required
        />
      </div>
    </>
  );
}
