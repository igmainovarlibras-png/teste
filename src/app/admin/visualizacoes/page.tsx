import { CircleCheck, ExternalLink, History, ImageIcon, Inbox } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { FilterChip, FilterSelect } from "@/components/admin/filters";
import { DashboardSkeleton, RedeBadge } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { BaseBadge, BaseLinha } from "@/components/views/base-pagavel";
import { RegistrarViewsButton } from "@/components/views/views-buttons";
import { ViewsTabs } from "@/components/views/views-tabs";
import { requireAdmin } from "@/lib/auth/session";
import { listarCampanhasAdmin } from "@/lib/campaigns/admin";
import { formatDataHoraBR } from "@/lib/dates";
import { REDE_LABEL } from "@/lib/demo/shared";
import { formatNumber, formatPercent } from "@/lib/format";
import { listarAssinantes } from "@/lib/subscriptions/admin";
import type { RedeSocial } from "@/lib/submissions/links";
import {
  FILTROS_VISUALIZACOES,
  POR_PAGINA_VIEWS,
  listarVisualizacoesAdmin,
  resumoVisualizacoes,
  type FiltroVisualizacoes,
  type VisualizacaoAdmin,
} from "@/lib/views/admin";

export const metadata: Metadata = { title: "Visualizações" };

const REDES: RedeSocial[] = ["tiktok", "instagram", "youtube"];

type SP = Awaited<PageProps<"/admin/visualizacoes">["searchParams"]>;
const texto = (v: SP[string]) => (typeof v === "string" ? v : undefined);

export default function VisualizacoesPage({ searchParams }: PageProps<"/admin/visualizacoes">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Visualizacoes searchParams={searchParams} />
    </Suspense>
  );
}

async function Visualizacoes({ searchParams }: { searchParams: PageProps<"/admin/visualizacoes">["searchParams"] }) {
  const user = await requireAdmin();
  const sp = await searchParams;

  const filtro: FiltroVisualizacoes = FILTROS_VISUALIZACOES.find((f) => f.id === sp.filtro)?.id ?? "para_conferir";
  const filtros = {
    campanha: texto(sp.campanha) || undefined,
    editor: texto(sp.editor) || undefined,
    rede: REDES.find((r) => r === texto(sp.rede)),
    filtro,
  };
  const pagina = Math.max(1, Number.parseInt(texto(sp.pagina) ?? "1", 10) || 1);

  const [{ itens, total }, resumo, campanhas, editores] = await Promise.all([
    listarVisualizacoesAdmin(filtros, pagina),
    resumoVisualizacoes(),
    listarCampanhasAdmin(),
    listarAssinantes(),
  ]);
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA_VIEWS));

  const link = (mudar: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filtros, pagina: undefined, ...mudar })) if (v) p.set(k, v);
    return `/admin/visualizacoes?${p.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="Visualizações"
        description="Confira as visualizações das publicações aprovadas e registre o que você vê no post. Tudo fica no histórico; nada vira ganho automaticamente."
      />
      <ViewsTabs ativa="conferencia" />
      {user.isDemo && <DemoBanner className="mb-4">Números fictícios. No modo demonstração nada é salvo.</DemoBanner>}

      <dl className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Resumo label="Publicações aprovadas" valor={resumo.aprovadas} />
        <Resumo label="Para conferir" valor={resumo.paraConferir} />
        <Resumo label="Nunca conferidas" valor={resumo.semVerificacao} />
        <Resumo label="Divergências" valor={resumo.divergentes} alerta={resumo.divergentes > 0} />
        <Resumo label="Base p/ pagamento (views)" valor={resumo.basePagavel} destaque />
      </dl>

      <p className="mb-4 text-xs text-ink-400">
        “Para conferir” = nunca conferida, conferida há mais de 7 dias, o editor informou números novos ou há divergência.
        A base para pagamento usa UMA leitura verificada por publicação (manual ou API oficial), nunca a soma; informadas
        pelo editor não entram. Divergências ficam fora até a equipe decidir.
      </p>

      <nav aria-label="O que mostrar" className="mb-4 flex flex-wrap gap-2">
        {FILTROS_VISUALIZACOES.map((f) => (
          <FilterChip key={f.id} href={link({ filtro: f.id })} ativo={f.id === filtro}>
            {f.label}
          </FilterChip>
        ))}
      </nav>

      <Form action="/admin/visualizacoes" className="surface mb-6 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_12rem_auto] lg:items-end">
        <input type="hidden" name="filtro" value={filtro} />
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
              {e.email ? ` (${e.email})` : ""}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect label="Rede social" name="rede" valor={filtros.rede}>
          <option value="">Todas</option>
          {REDES.map((r) => (
            <option key={r} value={r}>
              {REDE_LABEL[r]}
            </option>
          ))}
        </FilterSelect>
        <div className="flex gap-2">
          <Button type="submit" variant="secondary" className="h-11 flex-1 lg:flex-none">
            Filtrar
          </Button>
          <ButtonLink href="/admin/visualizacoes" variant="ghost" className="h-11">
            Limpar
          </ButtonLink>
        </div>
      </Form>

      {itens.length === 0 ? (
        <Card className="flex flex-col items-center py-14 text-center">
          {filtro === "para_conferir" || filtro === "divergentes" ? (
            <CircleCheck aria-hidden className="h-8 w-8 text-ok-400" />
          ) : (
            <Inbox aria-hidden className="h-8 w-8 text-ink-500" />
          )}
          <p className="mt-3 font-semibold">
            {filtro === "para_conferir"
              ? "Nada para conferir agora"
              : filtro === "divergentes"
                ? "Nenhuma divergência aberta"
                : "Nenhuma publicação aprovada por aqui"}
          </p>
          <p className="mt-1 text-sm text-ink-400">Só publicações aprovadas aparecem nesta página.</p>
        </Card>
      ) : (
        <Card className="p-0 sm:p-0">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[1120px] text-left text-sm">
              <thead className="border-b border-ink-700 text-xs uppercase tracking-wider text-ink-400">
                <tr>
                  <th scope="col" className="min-w-[15rem] px-5 py-3 font-medium sm:px-6">Publicação</th>
                  <th scope="col" className="px-3 py-3 font-medium">Editor</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Informadas</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Verificadas</th>
                  <th scope="col" className="min-w-[11rem] px-3 py-3 font-medium">Base p/ pagamento</th>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {itens.map((v) => (
                  <Linha key={v.id} v={v} />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {totalPaginas > 1 && (
        <nav aria-label="Páginas" className="mt-4 flex items-center justify-between text-sm">
          {pagina > 1 ? (
            <Link href={link({ pagina: String(pagina - 1) })} className="font-semibold text-gold-400 hover:text-gold-300">
              ← Anteriores
            </Link>
          ) : (
            <span />
          )}
          <span className="text-ink-400">
            Página {pagina} de {totalPaginas}
          </span>
          {pagina < totalPaginas ? (
            <Link href={link({ pagina: String(pagina + 1) })} className="font-semibold text-gold-400 hover:text-gold-300">
              Próximas →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}

function Resumo({
  label,
  valor,
  destaque = false,
  alerta = false,
}: {
  label: string;
  valor: number;
  destaque?: boolean;
  alerta?: boolean;
}) {
  return (
    <div className={alerta ? "surface border-warn-400/40 px-4 py-3" : "surface px-4 py-3"}>
      <dt className="text-xs uppercase tracking-wider text-ink-400">{label}</dt>
      <dd
        className={
          destaque
            ? "mt-1 font-display text-2xl font-bold tabular text-gold-gradient"
            : alerta
              ? "mt-1 font-display text-2xl font-bold tabular text-warn-400"
              : "mt-1 font-display text-2xl font-bold tabular"
        }
      >
        {formatNumber(valor)}
      </dd>
    </div>
  );
}

function Linha({ v }: { v: VisualizacaoAdmin }) {
  return (
    <tr className="align-top hover:bg-ink-800/40">
      <td className="px-5 py-3 sm:px-6">
        <Link href={`/admin/validacao/${v.id}#visualizacoes`} className="font-medium text-ink-100 hover:text-gold-300">
          {v.titulo}
        </Link>
        <p className="mt-0.5 text-xs text-ink-400">{v.campanha}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <RedeBadge rede={v.rede} />
          <a
            href={v.link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-gold-400 hover:text-gold-300"
          >
            Abrir post <ExternalLink aria-hidden className="h-3 w-3" />
          </a>
          {v.paraConferir && <Badge tone="warn">Para conferir</Badge>}
        </div>
      </td>
      <td className="px-3 py-3">
        <p className="text-ink-100">{v.editor}</p>
        <p className="text-xs text-ink-400">{v.email ?? "—"}</p>
      </td>
      <td className="whitespace-nowrap px-3 py-3 text-right">
        <p className="tabular text-ink-200">{v.informadas === null ? "—" : formatNumber(v.informadas)}</p>
        {v.informadasEm && <p className="text-xs text-ink-400">{formatDataHoraBR(v.informadasEm)}</p>}
        {v.ultimoComprovanteUrl && (
          <a
            href={v.ultimoComprovanteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-gold-400 hover:text-gold-300"
          >
            <ImageIcon aria-hidden className="h-3 w-3" /> Ver print
          </a>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-3 text-right">
        <p className="font-semibold tabular text-ok-400">{v.verificadas === null ? "—" : formatNumber(v.verificadas)}</p>
        <p className="text-xs text-ink-400">{v.verificadasEm ? formatDataHoraBR(v.verificadasEm) : "nunca conferida"}</p>
      </td>
      <td className="px-3 py-3">
        <BaseBadge base={{ situacao: v.baseSituacao }} />
        <p className="mt-1 text-xs">
          {v.baseSituacao === "divergente" ? (
            <span className="text-warn-400">
              Fora da base{v.diferenca !== null && <> · diferença de {formatPercent(v.diferenca)}</>}
            </span>
          ) : (
            <BaseLinha base={{ situacao: v.baseSituacao, baseViews: v.baseViews, baseOrigem: v.baseOrigem }} />
          )}
        </p>
      </td>
      <td className="px-5 py-3 sm:px-6">
        {v.baseSituacao === "divergente" ? (
          <Link
            href={`/admin/validacao/${v.id}#visualizacoes`}
            className="inline-flex h-8 items-center rounded-lg border border-warn-400/40 bg-warn-900 px-3 text-xs font-semibold text-warn-400 hover:border-warn-400"
          >
            Analisar divergência
          </Link>
        ) : (
          <RegistrarViewsButton id={v.id} titulo={v.titulo} informadas={v.informadas} comprovanteUrl={v.ultimoComprovanteUrl} />
        )}
        <Link
          href={`/admin/validacao/${v.id}#visualizacoes`}
          className="mt-2 flex items-center gap-1 text-xs text-ink-400 hover:text-ink-100"
        >
          <History aria-hidden className="h-3.5 w-3.5" /> Histórico
        </Link>
      </td>
    </tr>
  );
}
