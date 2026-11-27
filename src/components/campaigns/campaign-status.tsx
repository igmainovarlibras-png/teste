import { Badge, type BadgeTone } from "@/components/ui/badge";

type Situacao = "rascunho" | "ativa" | "pausada" | "encerrada";

const MAPA: Record<Situacao, { label: string; tone: BadgeTone }> = {
  rascunho: { label: "Rascunho", tone: "info" },
  ativa: { label: "Aberta", tone: "ok" },
  pausada: { label: "Pausada", tone: "warn" },
  encerrada: { label: "Encerrada", tone: "neutral" },
};

export function CampaignStatus({ status }: { status: Situacao }) {
  const s = MAPA[status];
  return (
    <Badge tone={s.tone} dot>
      {s.label}
    </Badge>
  );
}
