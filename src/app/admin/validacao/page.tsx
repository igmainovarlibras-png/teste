import { ExternalLink, FileSearch, Inbox } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { FilterChip, FilterSelect } from "@/components/admin/filters";
import { DashboardSkeleton, RedeBadge } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { ReviewActions } from "@/components/submissions/review-actions";
import { SubmissionStatus } from "@/components/submissions/submission-status";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { requireAdmin } from "@/lib/auth/session";
import { listarCampanhasAdmin } from "@/lib/campaigns/admin";
import { formatDataHoraBR } from "@/lib/dates";
import { REDE_LABEL } from "@/lib/demo/shared";
import { listarAssinantes } from "@/lib/subscriptions/admin";
import { POR_PAGINA, contarPublicacoes, listarPublicacoesAdmin, type FiltrosPublicacao, type PublicacaoAdmin } from "@/lib/submissions/admin";
import type { RedeSocial } from "@/lib/submissions/links";
import { ROTULO_PUBLICACAO, STATUS_PUBLICACAO_LISTA, isStatusPublicacao } from "@/lib/submissions/status";

export const metadata: Metadata = { title: "Validar publicações" };

const REDES: RedeSocial[] = ["tiktok", "instagram", "youtube"];

type SP = Awaited<PageProps<"/admin/validacao">["searchParams"]>;
const texto = (v: SP[string]) => (typeof v === "string" ? v : undefined);

export default function ValidacaoPage({ searchParams }: PageProps<"/admin/validacao">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Validacao searchParams={searchParams} />
    </Suspense>
  );
}

async function Validacao({ searchParams }: { searchParams: PageProps<"/admin/validacao">["searchParams"] }) {
  const user = await requireAdmin();
  const sp = await searchParams;

  const status = texto(sp.status);
  const rede = texto(sp.rede);
  const filtros: FiltrosPublicacao = {
    campanha: texto(sp.campanha) || undefined,
    editor: texto(sp.editor) || undefined,
    rede: REDES.find((r) => r === rede),
    status: isStatusPublicacao(status) ? status : undefined,
  };
  const pagina = Math.max(1, Number.parseInt(texto(sp.pagina) ?? "1", 10) || 1);

  const [{ itens, total }, contagem, campanhas, editores] = await Promise.all([
    listarPublicacoesAdmin(filtros, pagina),
    contarPublicacoes(),
    listarCampanhasAdmin(),
    listarAssinantes(),
  ]);
  const pendentes = contagem.aguardando + contagem.em_analise;
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  /** Link mantendo os filtros atuais e trocando só o que for passado. */
  const link = (mudar: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const atual: Record<string, string | undefined> = { ...filtros, pagina: undefined };
    for (const [k, v] of Object.entries({ ...atual, ...mudar })) if (v) p.set(k, v);
    const qs = p.toString();
    return qs ? `/admin/validacao?${qs}` : "/admin/validacao";
  };

  return (
    <>
      <PageHeader
        title="Validar publicações"
        description="Confira os links enviados pelos editores e aprove ou reprove cada um. Aprovar não gera ganho: os ganhos dependem das visualizações verificadas."
      />
      {user.isDemo && <DemoBanner className="mb-4">Publicações fictícias. No modo demonstração nada é salvo.</DemoBanner>}

      {/* Situações (com contagem) */}
      <nav aria-label="Filtrar por situação" className="mb-4 flex flex-wrap gap-2">
        <FilterChip href={link({ status: undefined })} ativo={!filtros.status}>
          Todas
        </FilterChip>
        {STATUS_PUBLICACAO_LISTA.map((s) => (
          <FilterChip key={s} href={link({ status: s })} ativo={filtros.status === s}>
            {ROTULO_PUBLICACAO[s].label} <span className="tabular text-ink-400">({contagem[s]})</span>
          </FilterChip>
        ))}
      </nav>

      {/* Filtros por campanha, editor e rede */}
      <Form action="/admin/validacao" className="surface mb-6 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_12rem_auto] lg:items-end">
        {filtros.status && <input type="hidden" name="status" value={filtros.status} />}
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
          <ButtonLink href="/admin/validacao" variant="ghost" className="h-11">
            Limpar
          </ButtonLink>
        </div>
      </Form>

      <p className="mb-3 text-sm text-ink-400">
        {total} publicação(ões) encontrada(s) · <strong className="text-ink-200">{pendentes}</strong> esperando avaliação no
        total
      </p>

      {itens.length === 0 ? (
        <Card className="flex flex-col items-center py-14 text-center">
          <Inbox aria-hidden className="h-8 w-8 text-ink-500" />
          <p className="mt-3 font-semibold">Nenhuma publicação por aqui</p>
          <p className="mt-1 text-sm text-ink-400">Quando os editores enviarem, as publicações aparecem nesta lista.</p>
        </Card>
      ) : (
        <Card className="p-0 sm:p-0">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[1040px] text-left text-sm">
              <thead className="border-b border-ink-700 text-xs uppercase tracking-wider text-ink-400">
                <tr>
                  <th scope="col" className="min-w-[15rem] px-5 py-3 font-medium sm:px-6">Publicação</th>
                  <th scope="col" className="px-3 py-3 font-medium">Editor</th>
                  <th scope="col" className="px-3 py-3 font-medium">Enviada em</th>
                  <th scope="col" className="min-w-[12rem] px-3 py-3 font-medium">Situação</th>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {itens.map((p) => (
                  <Linha key={p.id} p={p} />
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

function Linha({ p }: { p: PublicacaoAdmin }) {
  return (
    <tr className="align-top hover:bg-ink-800/40">
      <td className="px-5 py-3 sm:px-6">
        <Link href={`/admin/validacao/${p.id}`} className="font-medium text-ink-100 hover:text-gold-300">
          {p.titulo}
        </Link>
        <p className="mt-0.5 text-xs text-ink-400">{p.campanha}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <RedeBadge rede={p.rede} />
          <a
            href={p.link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-gold-400 hover:text-gold-300"
          >
            Link original <ExternalLink aria-hidden className="h-3 w-3" />
          </a>
        </div>
      </td>
      <td className="px-3 py-3">
        <p className="text-ink-100">{p.editor}</p>
        <p className="text-xs text-ink-400">{p.email ?? "—"}</p>
      </td>
      <td className="whitespace-nowrap px-3 py-3 text-ink-300">{formatDataHoraBR(p.enviadaEm)}</td>
      <td className="px-3 py-3">
        <SubmissionStatus status={p.status} />
        {p.revisadaPor && p.revisadaEm && (
          <p className="mt-1 text-xs text-ink-400">
            por {p.revisadaPor} · {formatDataHoraBR(p.revisadaEm)}
          </p>
        )}
        {p.motivo && <p className="mt-1 line-clamp-2 text-xs text-danger-400">Motivo: {p.motivo}</p>}
      </td>
      <td className="px-5 py-3 sm:px-6">
        <ReviewActions id={p.id} status={p.status} />
        <Link
          href={`/admin/validacao/${p.id}`}
          className="mt-2 inline-flex items-center gap-1 text-xs text-ink-400 hover:text-ink-100"
        >
          <FileSearch aria-hidden className="h-3.5 w-3.5" /> Detalhes e histórico
        </Link>
      </td>
    </tr>
  );
}
