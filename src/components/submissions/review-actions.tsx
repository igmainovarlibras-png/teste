import { Ban, CircleCheck, RotateCcw, ScanSearch, ShieldX } from "lucide-react";
import type { ReactNode } from "react";
import { ConfirmAction } from "@/components/admin/confirm-action";
import { avaliarPublicacao } from "@/lib/submissions/admin-actions";
import { ACOES_POR_STATUS, type AcaoAvaliacao, type StatusPublicacao } from "@/lib/submissions/status";

const icone = "h-3.5 w-3.5";

type Config = {
  label: string;
  icon: ReactNode;
  variant: "primary" | "secondary" | "danger" | "ghost";
  titulo: string;
  descricao: string;
  confirmar: string;
  perigo?: boolean;
  motivo?: string;
};

const CONFIG: Record<AcaoAvaliacao, Config> = {
  analisar: {
    label: "Iniciar análise",
    icon: <ScanSearch aria-hidden className={icone} />,
    variant: "secondary",
    titulo: "Marcar como em análise?",
    descricao: "Mostra para a equipe (e para o editor) que esta publicação está sendo conferida.",
    confirmar: "Marcar",
  },
  aprovar: {
    label: "Aprovar",
    icon: <CircleCheck aria-hidden className={icone} />,
    variant: "primary",
    titulo: "Aprovar esta publicação?",
    descricao:
      "Confirme que o link abre, que o vídeo é do editor e que segue as regras e requisitos da campanha. Aprovar NÃO gera ganho agora: os ganhos dependem das visualizações verificadas.",
    confirmar: "Aprovar",
  },
  reprovar: {
    label: "Reprovar",
    icon: <ShieldX aria-hidden className={icone} />,
    variant: "danger",
    titulo: "Reprovar esta publicação?",
    descricao: "Explique o motivo com clareza: o editor vai ver essa mensagem.",
    confirmar: "Reprovar",
    perigo: true,
    motivo: "Motivo da reprovação (o editor vai ver)",
  },
  invalidar: {
    label: "Invalidar",
    icon: <Ban aria-hidden className={icone} />,
    variant: "ghost",
    titulo: "Remover / invalidar esta publicação?",
    descricao:
      "Use quando o post foi apagado, é fraude ou deixou de cumprir as regras. É definitivo. Publicações com ganhos registrados não podem ser invalidadas.",
    confirmar: "Invalidar",
    perigo: true,
    motivo: "Motivo (o editor vai ver)",
  },
  reabrir: {
    label: "Reabrir análise",
    icon: <RotateCcw aria-hidden className={icone} />,
    variant: "secondary",
    titulo: "Reabrir a análise?",
    descricao: "A publicação volta para a fila como “aguardando análise”. O motivo anterior continua no histórico.",
    confirmar: "Reabrir",
  },
};

/** Botões de avaliação que valem para a situação atual (o banco confere de novo). */
export function ReviewActions({ id, status }: { id: string; status: StatusPublicacao }) {
  const acoes = ACOES_POR_STATUS[status];
  if (acoes.length === 0) return <span className="text-xs text-ink-500">Sem ações (definitivo)</span>;
  return (
    <div className="flex flex-wrap items-start gap-1.5">
      {acoes.map((acao) => {
        const c = CONFIG[acao];
        return (
          <ConfirmAction
            key={acao}
            action={avaliarPublicacao}
            campos={{ id, acao }}
            label={c.label}
            icon={c.icon}
            variant={c.variant}
            size="sm"
            titulo={c.titulo}
            descricao={c.descricao}
            confirmar={c.confirmar}
            perigo={c.perigo}
            campoTexto={c.motivo ? { name: "motivo", label: c.motivo, placeholder: "Ex.: o vídeo não usa o áudio original" } : undefined}
          />
        );
      })}
    </div>
  );
}
