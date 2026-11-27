import { CircleStop, Pause, Play, Rocket, Trash2 } from "lucide-react";
import { alterarSituacao, excluirCampanha } from "@/lib/campaigns/admin-actions";
import type { SituacaoCampanha } from "@/lib/campaigns/admin";
import { ConfirmAction } from "./confirm-action";

const icone = "h-4 w-4";

/**
 * Botões de ciclo de vida da campanha. Só aparecem os que valem para a
 * situação atual — e o banco recusa qualquer outra mudança.
 *   rascunho → Publicar / Excluir
 *   aberta   → Pausar / Encerrar
 *   pausada  → Retomar / Encerrar
 *   encerrada → nada (fica no histórico)
 */
export function StatusActions({ id, status, participantes }: { id: string; status: SituacaoCampanha; participantes: number }) {
  if (status === "encerrada") {
    return <p className="text-sm text-ink-400">Campanha encerrada — fica guardada no histórico.</p>;
  }

  const encerrar = (
    <ConfirmAction
      action={alterarSituacao}
      campos={{ id, acao: "encerrar" }}
      label="Encerrar"
      icon={<CircleStop aria-hidden className={icone} />}
      variant="danger"
      titulo="Encerrar campanha?"
      descricao={
        <>
          Encerrar é <strong className="text-ink-100">definitivo</strong>: a campanha não volta a ficar aberta e não
          recebe novas publicações. {participantes > 0 && `Os ${participantes} participantes, `}
          {participantes > 0 ? "as publicações e os ganhos continuam guardados." : "O histórico continua guardado."}
          {participantes > 0 && (
            <span className="mt-2 block text-warn-400">
              As views contam só até o encerramento: faça a conferência final das publicações aprovadas ANTES de encerrar.
              Depois, nenhuma conferência nova é aceita (os ganhos já conferidos ainda podem ser calculados e aprovados).
            </span>
          )}
        </>
      }
      confirmar="Sim, encerrar"
      perigo
    />
  );

  return (
    <div className="flex flex-wrap items-start gap-2">
      {status === "rascunho" && (
        <>
          <ConfirmAction
            action={alterarSituacao}
            campos={{ id, acao: "publicar" }}
            label="Publicar"
            icon={<Rocket aria-hidden className={icone} />}
            variant="primary"
            titulo="Publicar campanha?"
            descricao="Ela passa a aparecer para todos os editores logados, e qualquer editor já pode participar. Depois de publicada, não volta a ser rascunho."
            confirmar="Publicar agora"
          />
          <ConfirmAction
            action={excluirCampanha}
            campos={{ id }}
            label="Excluir rascunho"
            icon={<Trash2 aria-hidden className={icone} />}
            variant="ghost"
            titulo="Excluir este rascunho?"
            descricao="O rascunho, a capa e os vídeos enviados para ele serão apagados. Isso não pode ser desfeito."
            confirmar="Sim, excluir"
            perigo
          />
        </>
      )}
      {status === "ativa" && (
        <>
          <ConfirmAction
            action={alterarSituacao}
            campos={{ id, acao: "pausar" }}
            label="Pausar"
            icon={<Pause aria-hidden className={icone} />}
            titulo="Pausar campanha?"
            descricao="Enquanto estiver pausada, ninguém novo entra e não é possível enviar publicações. Quem já participa mantém o histórico. Você pode retomar quando quiser."
            confirmar="Pausar"
          />
          {encerrar}
        </>
      )}
      {status === "pausada" && (
        <>
          <ConfirmAction
            action={alterarSituacao}
            campos={{ id, acao: "retomar" }}
            label="Retomar"
            icon={<Play aria-hidden className={icone} />}
            variant="primary"
            titulo="Retomar campanha?"
            descricao="Ela volta a aceitar participantes e publicações."
            confirmar="Retomar"
          />
          {encerrar}
        </>
      )}
    </div>
  );
}
