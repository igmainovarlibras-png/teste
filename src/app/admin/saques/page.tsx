import { Ban, Banknote, CircleCheck, FileText, Inbox } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ConfirmAction } from "@/components/admin/confirm-action";
import { FilterChip } from "@/components/admin/filters";
import { DashboardSkeleton } from "@/components/dashboard/shared";
import { FinanceTabs } from "@/components/finance/finance-tabs";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { DemoBanner } from "@/components/ui/demo";
import { Field } from "@/components/ui/field";
import { requireAdmin } from "@/lib/auth/session";
import { formatDataHoraBR } from "@/lib/dates";
import { POR_PAGINA_FINANCEIRO, listarSaquesAdmin, resumoFinanceiro, type SaqueAdmin } from "@/lib/finance/admin";
import { pagarSaque, recusarSaque } from "@/lib/finance/admin-actions";
import { ROTULO_SAQUE, ROTULO_TIPO_CHAVE, ehTipoChavePix, formatarChavePix, type SituacaoSaque } from "@/lib/finance/regras";
import { formatBRL } from "@/lib/format";

export const metadata: Metadata = { title: "Saques" };

const FILTROS: { id: "abertos" | SituacaoSaque; label: string }[] = [
  { id: "abertos", label: "Aguardando pagamento" },
  { id: "pago", label: "Pagos" },
  { id: "recusado", label: "Recusados / cancelados" },
];

type SP = Awaited<PageProps<"/admin/saques">["searchParams"]>;
const texto = (v: SP[string]) => (typeof v === "string" ? v : undefined);

export default function SaquesPage({ searchParams }: PageProps<"/admin/saques">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Saques searchParams={searchParams} />
    </Suspense>
  );
}

async function Saques({ searchParams }: { searchParams: PageProps<"/admin/saques">["searchParams"] }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const filtro = FILTROS.find((f) => f.id === texto(sp.filtro))?.id ?? "abertos";
  const pagina = Math.max(1, Number.parseInt(texto(sp.pagina) ?? "1", 10) || 1);
  const [resumo, { itens, total }] = await Promise.all([
    resumoFinanceiro(),
    listarSaquesAdmin(filtro === "abertos" ? null : filtro, pagina),
  ]);
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA_FINANCEIRO));
  const link = (f: string, p?: number) => `/admin/saques?filtro=${f}${p && p > 1 ? `&pagina=${p}` : ""}`;

  return (
    <>
      <PageHeader
        title="Saques"
        description="Pedidos de saque via Pix. Faça o Pix pelo banco da empresa e registre aqui o código da transação. Nenhum dinheiro sai pelo app."
      />
      <FinanceTabs ativa="saques" />
      {user.isDemo && <DemoBanner className="mb-4">Números fictícios. No modo demonstração nada é salvo.</DemoBanner>}

      <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Resumo label={`Aguardando (${resumo.saquesAbertosQtd})`} valor={formatBRL(resumo.saquesAbertos)} destaque={resumo.saquesAbertosQtd > 0} />
        <Resumo label="Total já pago" valor={formatBRL(resumo.sacado)} />
        <Resumo label="Saldo dos editores" valor={formatBRL(resumo.saldoEditores)} />
      </dl>

      <nav aria-label="Situação dos saques" className="mb-4 flex flex-wrap gap-2">
        {FILTROS.map((f) => (
          <FilterChip key={f.id} href={link(f.id)} ativo={f.id === filtro}>
            {f.label}
          </FilterChip>
        ))}
      </nav>

      {itens.length === 0 ? (
        <Card className="flex flex-col items-center py-14 text-center">
          {filtro === "abertos" ? (
            <CircleCheck aria-hidden className="h-8 w-8 text-ok-400" />
          ) : (
            <Inbox aria-hidden className="h-8 w-8 text-ink-500" />
          )}
          <p className="mt-3 font-semibold">{filtro === "abertos" ? "Nenhum saque esperando pagamento" : "Nada por aqui"}</p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {itens.map((s) => (
            <ItemSaque key={s.id} s={s} />
          ))}
        </ul>
      )}

      {totalPaginas > 1 && (
        <nav aria-label="Páginas" className="mt-4 flex items-center justify-between text-sm">
          {pagina > 1 ? (
            <Link href={link(filtro, pagina - 1)} className="font-semibold text-gold-400 hover:text-gold-300">
              ← Anteriores
            </Link>
          ) : (
            <span />
          )}
          <span className="text-ink-400">
            Página {pagina} de {totalPaginas}
          </span>
          {pagina < totalPaginas ? (
            <Link href={link(filtro, pagina + 1)} className="font-semibold text-gold-400 hover:text-gold-300">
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

function ItemSaque({ s }: { s: SaqueAdmin }) {
  const r = ROTULO_SAQUE[s.situacao];
  const tipo = ehTipoChavePix(s.tipoChave) ? ROTULO_TIPO_CHAVE[s.tipoChave] : s.tipoChave;
  const chave = formatarChavePix(s.tipoChave, s.chave);
  const aberto = s.situacao === "solicitado" || s.situacao === "aprovado";
  return (
    <li className="surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-ink-100">{s.editor}</p>
          <p className="text-xs text-ink-400">{s.email ?? "—"}</p>
        </div>
        <div className="text-right">
          <p className="font-display text-2xl font-bold tabular">{formatBRL(s.valor)}</p>
          <Badge tone={r.tone} dot>
            {r.label}
          </Badge>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-ink-700 bg-ink-900 px-3.5 py-2.5">
        <span className="text-xs uppercase tracking-wider text-ink-400">Pix · {tipo}</span>
        <span className="min-w-0 flex-1 break-all font-mono text-sm text-ink-100">{chave}</span>
        <CopyButton texto={s.chave} rotulo="Copiar chave" />
      </div>

      <p className="mt-2 text-xs text-ink-400">
        Pedido em {formatDataHoraBR(s.pedidoEm)}
        {s.pagoEm && <> · pago em {formatDataHoraBR(s.pagoEm)}</>}
        {s.analisadoPor && <> · por {s.analisadoPor}</>}
      </p>
      {s.referencia && (
        <p className="mt-1 text-xs text-ink-300">
          Código do Pix: <span className="break-all font-mono text-ink-100">{s.referencia}</span>
        </p>
      )}
      {s.comprovanteUrl && (
        <a
          href={s.comprovanteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-gold-400 hover:text-gold-300"
        >
          <FileText aria-hidden className="h-3.5 w-3.5" /> Ver comprovante
        </a>
      )}
      {s.situacao === "recusado" && s.motivo && <p className="mt-1 text-xs text-ink-400">Motivo: {s.motivo}</p>}

      {aberto && (
        <div className="mt-4 flex flex-wrap gap-2">
          <ConfirmAction
            action={pagarSaque}
            campos={{ id: s.id, editor: s.editorId }}
            label="Registrar pagamento"
            icon={<Banknote aria-hidden className="h-4 w-4" />}
            variant="primary"
            size="sm"
            titulo="Registrar pagamento"
            descricao={
              <>
                Faça primeiro o Pix de <strong className="text-ink-100">{formatBRL(s.valor)}</strong> para{" "}
                <strong className="text-ink-100">{s.editor}</strong> na chave <span className="break-all font-mono text-ink-100">{chave}</span>.
                Depois registre aqui o código da transação. O mesmo código não pode ser usado duas vezes.
              </>
            }
            extra={
              <>
                <Field
                  id={`ref-${s.id}`}
                  label="Código do Pix (ID da transação / E2E)"
                  name="referencia"
                  placeholder="Ex.: E12345678202611091030abcdef123456"
                  autoComplete="off"
                  minLength={6}
                  maxLength={100}
                  required
                />
                <div className="space-y-1.5">
                  <label htmlFor={`comp-${s.id}`} className="block text-sm font-medium text-ink-200">
                    Comprovante (opcional)
                  </label>
                  <input
                    id={`comp-${s.id}`}
                    name="comprovante"
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    className="block w-full text-sm text-ink-300 file:mr-3 file:rounded-lg file:border file:border-ink-600 file:bg-ink-800 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-ink-100 hover:file:border-gold-600"
                  />
                  <p className="text-xs text-ink-400">PDF, JPG, PNG ou WEBP de até 5 MB. Só o editor e a equipe abrem.</p>
                </div>
              </>
            }
            confirmar="Confirmar pagamento"
          />
          <ConfirmAction
            action={recusarSaque}
            campos={{ id: s.id }}
            label="Recusar"
            icon={<Ban aria-hidden className="h-4 w-4" />}
            variant="ghost"
            size="sm"
            perigo
            titulo="Recusar este saque?"
            descricao={
              <>
                {formatBRL(s.valor)} volta para o saldo de <strong className="text-ink-100">{s.editor}</strong>, que poderá
                pedir de novo (ex.: com outra chave Pix).
              </>
            }
            campoTexto={{ name: "motivo", label: "Motivo (o editor vai ver)", placeholder: "Ex.: a chave Pix não está no nome do editor." }}
            confirmar="Recusar saque"
          />
        </div>
      )}
    </li>
  );
}

function Resumo({ label, valor, destaque = false }: { label: string; valor: string; destaque?: boolean }) {
  return (
    <div className="surface px-4 py-3">
      <dt className="text-xs uppercase tracking-wider text-ink-400">{label}</dt>
      <dd className={destaque ? "mt-1 font-display text-2xl font-bold tabular text-gold-gradient" : "mt-1 font-display text-2xl font-bold tabular"}>
        {valor}
      </dd>
    </div>
  );
}
