import type { Metadata } from "next";
import Link from "next/link";
import { SignupForm } from "@/components/auth/signup-form";
import { DemoBanner } from "@/components/ui/demo";
import { isDemoMode } from "@/lib/env";

export const metadata: Metadata = { title: "Criar conta" };

export default function CadastroPage() {
  return (
    <>
      <h1 className="font-display text-3xl font-bold tracking-tight">Crie sua conta de editor</h1>
      <p className="mt-2 text-ink-400">
        É gratuito: depois do cadastro, você já pode participar das campanhas.
      </p>

      {isDemoMode && (
        <DemoBanner className="mt-6">
          O Supabase ainda não foi conectado: o formulário valida os dados, mas não cria contas.
        </DemoBanner>
      )}

      <div className="mt-8">
        <SignupForm />
      </div>

      <p className="mt-6 text-center text-sm text-ink-400">
        Já tem conta?{" "}
        <Link href="/entrar" className="font-semibold text-gold-400 hover:text-gold-300">
          Entrar
        </Link>
      </p>
    </>
  );
}
