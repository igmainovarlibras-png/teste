import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardSkeleton } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { Card, CardHeader } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Perfil" };

export default function PerfilPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Perfil />
    </Suspense>
  );
}

async function Perfil() {
  const user = await requireUser();

  return (
    <>
      <PageHeader title="Perfil" description="Seus dados de acesso." />
      <Card className="max-w-3xl">
        <CardHeader title="Seus dados" description="A edição do perfil chega numa próxima etapa." />
        <dl className="grid gap-5 sm:grid-cols-2">
          <Dado label="Nome" valor={user.name} />
          <Dado label="E-mail" valor={user.email ?? "—"} />
          <Dado label="Tipo de conta" valor={user.role === "admin" ? "Administrador" : "Editor"} />
          <Dado label="Acesso" valor="Completo e gratuito" />
        </dl>
        {user.isDemo && <p className="mt-5 text-xs text-info-400">Perfil fictício do modo demonstração.</p>}
      </Card>
    </>
  );
}

function Dado({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs uppercase tracking-wider text-ink-400">{label}</dt>
      <dd className="mt-1 break-words font-medium text-ink-100">{valor}</dd>
    </div>
  );
}
