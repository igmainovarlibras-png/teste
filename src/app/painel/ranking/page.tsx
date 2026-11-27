import { Trophy } from "lucide-react";
import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";

export const metadata: Metadata = { title: "Ranking e conquistas" };

export default function RankingPage() {
  return (
    <ComingSoon
      icon={Trophy}
      title="Ranking e conquistas"
      description="Veja sua posição e desbloqueie conquistas."
      items={["Ranking do mês por views válidas", "Conquistas e marcos da sua jornada", "Destaques por campanha"]}
      note="O ranking é só incentivo: todos que cumprem os requisitos recebem, em qualquer posição."
    />
  );
}
