"use client";

import { CircleCheck, LoaderCircle, UserX, Users } from "lucide-react";
import { useActionState } from "react";
import { FormMessage } from "@/components/auth/form-message";
import { Button } from "@/components/ui/button";
import { participarDaCampanha, type ParticiparState } from "@/lib/campaigns/actions";
import type { Participacao } from "@/lib/campaigns/data";
import { formatDataHoraBR } from "@/lib/dates";

type Props = {
  campanhaId: string;
  /** Participação já registrada (data e situação), ou null. */
  participacao: Participacao | null;
  /** Por que a campanha não aceita novos participantes (null = aceita). */
  motivoFechada: string | null;
};

/** Caixa de participação da campanha (gratuita). Quem decide é sempre o servidor (e o banco). */
export function JoinCampaign({ campanhaId, participacao, motivoFechada }: Props) {
  const [state, action, pending] = useActionState<ParticiparState, FormData>(participarDaCampanha, {});
  const removida = participacao?.situacao === "removida";
  const participando = participacao?.situacao === "ativa" || state.status === "ok";

  return (
    <div className="space-y-3">
      {removida ? (
        <div className="flex items-start gap-2 rounded-xl border border-danger-400/30 bg-danger-900 px-4 py-3 text-sm text-danger-400">
          <UserX aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          Sua participação nesta campanha foi encerrada pela equipe. Seu histórico continua guardado.
        </div>
      ) : participando ? (
        <>
          <div className="rounded-xl border border-ok-400/30 bg-ok-900 px-4 py-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-ok-400">
              <CircleCheck aria-hidden className="h-4 w-4" />
              Você participa desta campanha
            </p>
            {participacao && (
              <p className="mt-1 pl-6 text-xs text-ok-400/80">Desde {formatDataHoraBR(participacao.entrouEm)}</p>
            )}
          </div>
          {state.message && state.status === "ok" && <FormMessage tone="ok">{state.message}</FormMessage>}
          <p className="text-xs text-ink-400">
            Os vídeos originais estão liberados para você, e você já pode enviar publicações desta campanha.
          </p>
        </>
      ) : motivoFechada ? (
        <div className="space-y-2">
          <Button variant="secondary" className="w-full" disabled>
            Não aceita novos participantes
          </Button>
          <p className="text-center text-xs text-ink-400">{motivoFechada}</p>
        </div>
      ) : (
        <form action={action}>
          <input type="hidden" name="campanhaId" value={campanhaId} />
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <Users aria-hidden className="h-4 w-4" />}
            {pending ? "Verificando…" : "Participar da campanha"}
          </Button>
          <p className="mt-2 text-center text-xs text-ink-400">
            É gratuito. Ao participar, você libera os vídeos originais desta campanha.
          </p>
        </form>
      )}

      {state.status && state.status !== "ok" && state.message && <FormMessage tone="error">{state.message}</FormMessage>}
    </div>
  );
}
