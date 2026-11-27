import { History, Scissors, Shield, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/auth/login-form";
import { Button } from "@/components/ui/button";
import { DemoTag } from "@/components/ui/demo";
import { entrarDemo } from "@/lib/auth/actions";
import { isDemoMode } from "@/lib/env";

export const metadata: Metadata = { title: "Entrar" };

const PERFIS_DEMO = [
  { persona: "gratuito", label: "Editor novo", icon: Sparkles },
  { persona: "assinante", label: "Editor com dados", icon: Scissors },
  { persona: "vencido", label: "Editor antigo", icon: History },
  { persona: "admin", label: "Administrador", icon: Shield },
] as const;

export default function EntrarPage() {
  return (
    <>
      <h1 className="font-display text-3xl font-bold tracking-tight">Bem-vindo de volta</h1>
      <p className="mt-2 text-ink-400">Entre para ver suas campanhas, views e ganhos.</p>

      <div className="mt-8">
        <LoginForm />
      </div>

      <p className="mt-6 text-center text-sm text-ink-400">
        Ainda não tem conta?{" "}
        <Link href="/cadastro" className="font-semibold text-gold-400 hover:text-gold-300">
          Cadastre-se
        </Link>
      </p>

      {isDemoMode && (
        <section
          aria-labelledby="demo-titulo"
          className="mt-10 rounded-2xl border border-dashed border-info-400/40 bg-info-900/40 p-5"
        >
          <div className="flex items-center gap-2">
            <DemoTag />
            <h2 id="demo-titulo" className="text-sm font-semibold text-info-400">
              Acesso demonstrativo
            </h2>
          </div>
          <p className="mt-2 text-sm text-ink-400">
            O Supabase ainda não foi conectado. Explore as telas com dados fictícios — nada é salvo.
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {PERFIS_DEMO.map(({ persona, label, icon: Icon }) => (
              <form key={persona} action={entrarDemo}>
                <input type="hidden" name="persona" value={persona} />
                <Button type="submit" variant="secondary" className="w-full">
                  <Icon aria-hidden className="h-4 w-4" /> {label}
                </Button>
              </form>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
