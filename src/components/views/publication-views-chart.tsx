import { BarChart3 } from "lucide-react";
import { LineChart } from "@/components/charts/line-chart";
import { formatDataHoraBR } from "@/lib/dates";
import { ehVerificada, type OrigemMetrica } from "@/lib/views/regras";
import { seriesDaPublicacao, temDadosParaGrafico } from "@/lib/views/series";

type LeituraBase = { total: number; validas: number; origem: OrigemMetrica; em: string };

/** Aviso padrão quando não há leituras reais suficientes. */
export function SemDadosGrafico({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-dashed border-ink-700 bg-ink-900 px-3.5 py-3 text-sm text-ink-400">
      <BarChart3 aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/**
 * Evolução das views de UMA publicação: verificadas × informadas, com a
 * última conferência marcada. Só usa leituras reais; com menos de 2
 * leituras mostra um aviso em vez do gráfico.
 */
export function PublicationViewsChart({
  leituras,
  titulo,
  demo = false,
}: {
  leituras: LeituraBase[];
  titulo: string;
  demo?: boolean;
}) {
  if (demo) {
    return <SemDadosGrafico>No modo demonstração os gráficos ficam vazios: eles só usam dados reais do banco.</SemDadosGrafico>;
  }
  const s = seriesDaPublicacao(
    leituras.map((l) => ({ em: l.em, total: l.total, validas: l.validas, verificada: ehVerificada(l.origem) })),
  );
  if (!temDadosParaGrafico([s.verificadas, s.informadas])) {
    return (
      <SemDadosGrafico>
        Ainda não existem dados suficientes para o gráfico desta publicação (é preciso pelo menos 2 leituras registradas).
      </SemDadosGrafico>
    );
  }
  const ultima = s.verificadas.at(-1);
  return (
    <LineChart
      titulo={`Evolução das visualizações — ${titulo}`}
      comHora
      altura={200}
      marcador={ultima ? { x: ultima.x, rotulo: `Última conferência: ${formatDataHoraBR(new Date(ultima.x).toISOString())}` } : null}
      series={[
        { id: "verificadas", nome: "Verificadas (válidas)", cor: "var(--chart-1)", pontos: s.verificadas },
        { id: "informadas", nome: "Informadas pelo editor", cor: "var(--chart-2)", pontos: s.informadas, tracejada: true },
      ]}
    />
  );
}
