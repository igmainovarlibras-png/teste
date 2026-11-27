import { ArrowRight, Search, Users } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { DashboardSkeleton } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DemoBanner } from "@/components/ui/demo";
import { requireAdmin } from "@/lib/auth/session";
import { formatDateBR } from "@/lib/dates";
import { listarAssinantes, type Assinante } from "@/lib/subscriptions/admin";

export const metadata: Metadata = { title: "Editores" };

/** Busca sem diferenciar maiúsculas e acentos. */
function normalizar(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export default function AdminEditoresPage({ searchParams }: PageProps<"/admin/editores">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Editores searchParams={searchParams} />
    </Suspense>
  );
}

async function Editores({ searchParams }: { searchParams: PageProps<"/admin/editores">["searchParams"] }) {
  const user = await requireAdmin();
  const [todos, sp] = await Promise.all([listarAssinantes(), searchParams]);
  const busca = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const termo = normalizar(busca);
  const visiveis = todos.filter((a) => !termo || normalizar(`${a.nome} ${a.email ?? ""}`).includes(termo));

  return (
    <>
      <PageHeader
        title="Editores"
        description="Todos os editores cadastrados. A plataforma é gratuita: todo editor tem acesso completo, sem plano nem pagamento."
      />
      {user.isDemo && <DemoBanner className="mb-4">Editores fictícios.</DemoBanner>}

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-300">
          <strong className="tabular text-ink-100">{todos.length}</strong> editor(es) cadastrado(s)
        </p>
        <Form action="/admin/editores" className="flex gap-2" role="search">
          <label htmlFor="busca-editor" className="sr-only">
            Buscar por nome ou e-mail
          </label>
          <div className="relative min-w-0 flex-1 sm:w-72">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
            <input
              id="busca-editor"
              name="q"
              type="search"
              defaultValue={busca}
              placeholder="Nome ou e-mail"
              className="h-10 w-full rounded-xl border border-ink-700 bg-ink-900 pl-9 pr-3 text-[16px] text-ink-100 placeholder:text-ink-500 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/25 sm:text-sm"
            />
          </div>
          <Button type="submit" variant="secondary" size="sm" className="h-10">
            Buscar
          </Button>
        </Form>
      </div>

      {todos.length === 0 ? (
        <Card className="flex flex-col items-center py-14 text-center">
          <Users aria-hidden className="h-8 w-8 text-ink-500" />
          <p className="mt-3 font-semibold">Nenhum editor cadastrado ainda</p>
          <p className="mt-1 max-w-sm text-sm text-ink-400">Quando alguém se cadastrar, aparece aqui.</p>
        </Card>
      ) : visiveis.length === 0 ? (
        <Card className="py-12 text-center text-sm text-ink-400">
          Nenhum editor encontrado{busca && <> para “{busca}”</>}.
        </Card>
      ) : (
        <Card className="p-0 sm:p-0">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-b border-ink-700 text-xs uppercase tracking-wider text-ink-400">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Editor</th>
                  <th scope="col" className="px-3 py-3 font-medium">Cadastro</th>
                  <th scope="col" className="px-5 py-3 sm:px-6">
                    <span className="sr-only">Detalhes</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {visiveis.map((a) => (
                  <Linha key={a.userId} a={a} />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

function Linha({ a }: { a: Assinante }) {
  return (
    <tr className="hover:bg-ink-800/50">
      <td className="px-5 py-3 sm:px-6">
        <Link href={`/admin/editores/${a.userId}`} className="font-medium text-ink-100 hover:text-gold-300">
          {a.nome}
        </Link>
        <p className="text-xs text-ink-400">{a.email ?? "—"}</p>
      </td>
      <td className="whitespace-nowrap px-3 py-3 text-ink-400">{formatDateBR(a.cadastradoEm)}</td>
      <td className="px-5 py-3 text-right sm:px-6">
        <Link
          href={`/admin/editores/${a.userId}`}
          className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-semibold text-gold-400 hover:text-gold-300"
        >
          Detalhes <ArrowRight aria-hidden className="h-3.5 w-3.5" />
        </Link>
      </td>
    </tr>
  );
}
