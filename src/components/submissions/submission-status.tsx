import { Badge } from "@/components/ui/badge";
import { ROTULO_PUBLICACAO, type StatusPublicacao } from "@/lib/submissions/status";

export function SubmissionStatus({ status }: { status: StatusPublicacao }) {
  const r = ROTULO_PUBLICACAO[status];
  return (
    <Badge tone={r.tone} dot>
      {r.label}
    </Badge>
  );
}
