import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CampaignForm } from "@/components/admin/campaign-form";
import { DashboardSkeleton } from "@/components/dashboard/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { DemoBanner } from "@/components/ui/demo";
import { requireAdmin } from "@/lib/auth/session";
import { VALORES_VAZIOS } from "@/lib/campaigns/form";

export const metadata: Metadata = { title: "Nova campanha" };

export default function NovaCampanhaPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <NovaCampanha />
    </Suspense>
  );
}

async function NovaCampanha() {
  const user = await requireAdmin();
  return (
    <>
      <Link
        href="/admin/campanhas"
        className="mb-5 inline-flex items-center gap-1.5 text-sm text-ink-400 hover:text-ink-100"
      >
        <ArrowLeft aria-hidden className="h-4 w-4" /> Todas as campanhas
      </Link>
      <PageHeader
        title="Nova campanha"
        description="Preencha os dados. Ela fica salva como rascunho — os editores só veem depois que você publicar."
      />
      {user.isDemo && (
        <DemoBanner className="mb-6">Modo demonstração: o formulário valida os dados, mas nada é salvo.</DemoBanner>
      )}
      <CampaignForm inicial={VALORES_VAZIOS} />
    </>
  );
}
