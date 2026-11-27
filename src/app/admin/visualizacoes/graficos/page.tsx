import { PlugZap } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import { Suspense } from "react";
import { FilterChip, FilterSelect } from "@/components/admin/filters";
import { BarList } from "@/components/charts/bar-list";
import { LineChart } from "@/components/charts/line-chart";
import { DashboardSkeleton } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { SemDadosGrafico } from "@/components/views/publication-views-chart";
import { ViewsTabs } from "@/components/views/views-tabs";
import { requireAdmin } from "@/lib/auth/session";
import { listarCampanhasAdmin } from "@/lib/campaigns/admin";
import { agoraISO, dataValida, formatDateBR, paraDataLocal } from "@/lib/dates";
import { REDE_LABEL } from "@/lib/demo/shared";
import { formatNumber } from "@/lib/format";
import { listarAssinantes } from "@/lib/subscriptions/admin";
import type { RedeSocial } from "@/lib/submissions/links";
import { listarIntegracoes, serieVisualizacoesAdmin } from "@/lib/views/admin";
import { FONTES } from "@/lib/views/fontes";
import { diasDoPeriodo, organizarSerieAdmin } from "@/lib/views/series";

export const metadata: Metadata = { title: "Gráficos de visualizações" };

const REDES: RedeSocial[] = ["tiktok", "instagram", "youtube"];
const PRESETS = [7, 30, 90] as const;
const CORES = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)", "var(--chart-7)"];

type SP = Awaited<PageProps<"/admin/visualizacoes/graficos">["searchParams"]>;
const texto = (v: SP[string]) => (typeof v === "string" ? v : undefined);

/** Soma dias a uma data AAAA-MM-DD. */
function somarDias(data: string, dias: number): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export default function GraficosPage({ searchParams }: PageProps<"/admin/visualizacoes/graficos">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Graficos searchParams={searchParams} />
    </Suspense>
  );
}

async function Graficos({ searchParams }: { searchParams: PageProps<"/admin/visualizacoes/graficos">["searchParams"] }) {
  const user = await requireAdmin();
  const sp = await searchParams;

  // Período: padrão últimos 30 dias (horário de Brasília); no máximo 1 ano.
  const hoje = paraDataLocal(agoraISO());
  const preset = PRESETS.find((p) => String(p) === texto(sp.dias));
  let fim = dataValida(texto(sp.ate) ?? "") ? texto(sp.ate)! : hoje;
  let inicio = dataValida(texto(sp.de) ?? "") ? texto(sp.de)! : somarDias(fim, -((preset ?? 30) - 1));
  if (preset) {
    fim = hoje;
    inicio = somarDias(hoje, -(preset - 1));
  }
  let avisoPeriodo: string | null = null;
  if (inicio > fim) {
    [inicio, fim] = [fim, inicio];
    avisoPeriodo = "As datas estavam invertidas e foram trocadas.";
  }
  if (diasDoPeriodo(inicio, fim).length > 366) {
    inicio = somarDias(fim, -365);
    avisoPeriodo = "O período máximo é de 1 ano: ajustamos o início.";
  }

  const filtros = {
    inicio,
    fim,
    campanha: texto(sp.campanha) || undefined,
    editor: texto(sp.editor) || undefined,
    rede: REDES.find((r) => r === texto(sp.rede)),
  };

  const [linhas, campanhas, editores, integracoes] = await Promise.all([
    serieVisualizacoesAdmin(filtros),
    listarCampanhasAdmin(),
    listarAssinantes(),
    listarIntegracoes(),
  ]);
  // Uma API só aparece como "Ativa" se houver integração ATIVA cadastrada no banco para a rede.
  const apiAtiva = (rede: RedeSocial | null) => rede !== null && integracoes.some((i) => i.rede === rede && i.situacao === "ativa");
  const dias = diasDoPeriodo(inicio, fim);
  const r = organizarSerieAdmin(linhas, dias);

  // Cor acompanha a CAMPANHA (ordem alfabética entre as exibidas), nunca a posição no ranking.
  const exibidas = [...r.principais].sort((a, b) => a.nome.localeCompare(b.nome));
  const corDa = new Map(exibidas.map((c, i) => [c.id, CORES[i]]));
  const seriesCampanhas = [
    ...exibidas.map((c) => ({ id: c.id, nome: c.nome, cor: corDa.get(c.id)!, pontos: c.pontos })),
    ...(r.outras ? [{ id: r.outras.id, nome: r.outras.nome, cor: "var(--chart-outras)", pontos: r.outras.pontos }] : []),
  ];
  const barras = [
    ...r.principais.map((c) => ({
      id: c.id,
      nome: c.nome,
      valor: c.final,
      cor: corDa.get(c.id)!,
      detalhe: `${formatNumber(c.publicacoes)} publicação(ões) conferida(s)`,
    })),
    ...(r.outras
      ? [{ id: "outras", nome: r.outras.nome, valor: r.outras.final, cor: "var(--chart-outras)", detalhe: "Demais campanhas somadas" }]
      : []),
  ];

  const inicioValor = r.geral[0]?.y ?? 0;
  const fimValor = r.geral.at(-1)?.y ?? 0;
  const linkPreset = (d: number) => {
    const p = new URLSearchParams({ dias: String(d) });
    for (const [k, v] of Object.entries({ campanha: filtros.campanha, editor: filtros.editor, rede: filtros.rede })) if (v) p.set(k, v);
    return `/admin/visualizacoes/graficos?${p.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="Visualizações"
        description="Evolução das visualizações VERIFICADAS das publicações aprovadas. Só dados reais registrados no banco; views informadas não entram."
      />
      <ViewsTabs ativa="graficos" />
      {user.isDemo && (
        <DemoBanner className="mb-4">No modo demonstração os gráficos ficam vazios: eles só usam dados reais do banco.</DemoBanner>
      )}

      {/* Filtros: período, campanha, editor e rede */}
      <nav aria-label="Período rápido" className="mb-3 flex flex-wrap gap-2">
        {PRESETS.map((d) => (
          <FilterChip key={d} href={linkPreset(d)} ativo={preset === d || (!preset && !sp.de && !sp.ate && d === 30)}>
            Últimos {d} dias
          </FilterChip>
        ))}
      </nav>
      <Form
        action="/admin/visualizacoes/graficos"
        className="surface mb-6 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[9.5rem_9.5rem_1fr_1fr_9rem_auto] lg:items-end"
      >
        <DataFiltro label="De" name="de" valor={inicio} />
        <DataFiltro label="Até" name="ate" valor={fim} />
        <FilterSelect label="Campanha" name="campanha" valor={filtros.campanha}>
          <option value="">Todas as campanhas</option>
          {campanhas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect label="Editor" name="editor" valor={filtros.editor}>
          <option value="">Todos os editores</option>
          {editores.map((e) => (
            <option key={e.userId} value={e.userId}>
              {e.nome}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect label="Rede" name="rede" valor={filtros.rede}>
          <option value="">Todas</option>
          {REDES.map((rd) => (
            <option key={rd} value={rd}>
              {REDE_LABEL[rd]}
            </option>
          ))}
        </FilterSelect>
        <div className="flex gap-2">
          <Button type="submit" variant="secondary" className="h-11 flex-1 lg:flex-none">
            Aplicar
          </Button>
          <ButtonLink href="/admin/visualizacoes/graficos" variant="ghost" className="h-11">
            Limpar
          </ButtonLink>
        </div>
      </Form>
      {avisoPeriodo && <p className="mb-4 text-sm text-warn-400">{avisoPeriodo}</p>}
      <p className="mb-4 text-sm text-ink-400">
        Período: {formatDateBR(inicio)} a {formatDateBR(fim)} (horário de Brasília).
      </p>

      {!r.temDados ? (
        <Card className="mb-6">
          <SemDadosGrafico>
            {user.isDemo
              ? "Modo demonstração: sem dados reais para os gráficos."
              : "Ainda não existem visualizações verificadas para montar os gráficos com este período e estes filtros. Elas aparecem depois que a equipe registrar conferências em publicações aprovadas."}
          </SemDadosGrafico>
        </Card>
      ) : (
        <>
          <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Numero label="Views verificadas no fim do período" valor={fimValor} destaque />
            <Numero label="Crescimento no período" valor={fimValor - inicioValor} prefixo={fimValor - inicioValor > 0 ? "+" : ""} />
            <Numero label="Campanhas com views verificadas" valor={r.campanhas.filter((c) => c.final > 0).length} />
            <Numero label="Publicações conferidas" valor={r.campanhas.reduce((s, c) => s + c.publicacoes, 0)} />
          </dl>

          <Card className="mb-6">
            <CardHeader
              title="Visualizações verificadas — geral"
              description="Cada dia = soma da última conferência de cada publicação aprovada até o fim daquele dia."
            />
            <LineChart
              titulo="Visualizações verificadas por dia, todas as campanhas filtradas"
              modo="linha"
              series={[{ id: "geral", nome: "Views verificadas", cor: "var(--chart-1)", pontos: r.geral }]}
            />
          </Card>

          <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
            <Card>
              <CardHeader
                title="Evolução por campanha"
                description={r.outras ? "As 7 maiores campanhas; as demais aparecem juntas em “Outras”." : "Uma linha por campanha."}
              />
              <LineChart titulo="Visualizações verificadas por dia e por campanha" modo="linha" series={seriesCampanhas} altura={260} />
            </Card>
            <Card>
              <CardHeader title="Comparação entre campanhas" description={`Views verificadas em ${formatDateBR(fim)}.`} />
              <BarList titulo="Comparação de views verificadas entre campanhas" itens={barras} />
            </Card>
          </div>
        </>
      )}

      {/* Preparação para APIs: mostra a verdade sobre cada fonte */}
      <Card className="mt-6">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <PlugZap aria-hidden className="h-4 w-4 text-gold-400" /> Fontes de dados
            </span>
          }
          description="Cada leitura guarda de onde veio, quando e quem conferiu (ou qual integração leu). Valem para pagamento a conferência manual e as APIs oficiais; nunca somadas. Nada é simulado nem copiado das páginas."
        />
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {FONTES.map((f) => {
            const ativa = f.tipo === "api" ? apiAtiva(f.rede) : f.situacao === "ativa";
            return (
              <li key={f.origem} className="rounded-xl border border-ink-700 bg-ink-900 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ink-100">{f.nome}</p>
                  <Badge tone={ativa ? "ok" : "neutral"} dot>
                    {ativa ? "Ativa" : "Não conectada"}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-ink-400">{f.descricao}</p>
                <p className="mt-1 text-xs text-ink-500">
                  {f.contaComoValida
                    ? f.tipo === "api"
                      ? "Vale para pagamento quando autenticada, conferida e registrada pelo servidor."
                      : "Vale para pagamento."
                    : "Nunca vale para pagamento."}
                </p>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 rounded-xl border border-ink-700 bg-ink-900 px-4 py-3">
          <p className="text-sm font-semibold text-ink-100">Integrações cadastradas</p>
          {integracoes.length === 0 ? (
            <p className="mt-1 text-xs text-ink-400">
              Nenhuma ainda. Por enquanto só a conferência manual alimenta a base para pagamento.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-sm">
              {integracoes.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-2">
                  <span className="text-ink-100">{i.nome}</span>
                  <span className="text-xs text-ink-400">{REDE_LABEL[i.rede]}</span>
                  <Badge tone={i.situacao === "ativa" ? "ok" : i.situacao === "suspensa" ? "warn" : "neutral"}>
                    {i.situacao === "ativa" ? "Ativa" : i.situacao === "suspensa" ? "Suspensa" : "Inativa"}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}

function Numero({ label, valor, destaque = false, prefixo = "" }: { label: string; valor: number; destaque?: boolean; prefixo?: string }) {
  return (
    <div className="surface px-4 py-3">
      <dt className="text-xs uppercase tracking-wider text-ink-400">{label}</dt>
      <dd className={destaque ? "mt-1 font-display text-2xl font-bold text-gold-gradient" : "mt-1 font-display text-2xl font-bold"}>
        {prefixo}
        {formatNumber(valor)}
      </dd>
    </div>
  );
}

function DataFiltro({ label, name, valor }: { label: string; name: string; valor: string }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={`filtro-${name}`} className="block text-xs font-medium uppercase tracking-wider text-ink-400">
        {label}
      </label>
      <input
        id={`filtro-${name}`}
        name={name}
        type="date"
        defaultValue={valor}
        className="h-11 w-full min-w-0 rounded-xl border border-ink-700 bg-ink-900 px-3 text-[16px] text-ink-100 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/25 sm:text-sm"
      />
    </div>
  );
}
