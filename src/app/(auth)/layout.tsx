import { BadgeCheck, Coins, Trophy } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Mascot } from "@/components/brand/mascot";
import { BRAND } from "@/lib/brand";

const pontos = [
  { icon: Coins, text: "Ganhe por views válidas em cada campanha — sem precisar ser o primeiro do ranking." },
  { icon: BadgeCheck, text: "Regras claras, metas e limites visíveis antes de você postar." },
  { icon: Trophy, text: "Ranking e conquistas para quem corta com estilo." },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {/* Painel da marca (computador) */}
      <aside className="relative hidden overflow-hidden border-r border-ink-700/60 bg-ink-900 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          aria-hidden
          className="pointer-events-none absolute -left-40 top-1/3 h-[34rem] w-[34rem] rounded-full bg-gold-500/10 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.04] [background-image:linear-gradient(var(--color-ink-100)_1px,transparent_1px),linear-gradient(90deg,var(--color-ink-100)_1px,transparent_1px)] [background-size:44px_44px]"
        />

        <Logo size="md" className="relative" />

        <div className="relative max-w-lg">
          <Mascot
            title={`Mascote da ${BRAND.company}`}
            className="mb-8 h-36 w-36 drop-shadow-[0_18px_40px_rgba(212,160,50,0.35)]"
          />
          <h1 className="font-display text-4xl font-extrabold leading-[1.1] tracking-tight xl:text-5xl">
            <span className="text-gold-gradient">{BRAND.tagline}</span>
          </h1>
          <p className="mt-4 text-lg text-ink-300">
            A plataforma privada da {BRAND.company} para editores que transformam cortes em renda.
          </p>
          <ul className="mt-8 space-y-4">
            {pontos.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-ink-300">
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-gold-700/60 bg-gold-900 text-gold-300">
                  <Icon aria-hidden className="h-4 w-4" />
                </span>
                <span className="pt-1 text-sm leading-relaxed">{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-ink-500">
          © {BRAND.company} · Acesso restrito a editores autorizados.
        </p>
      </aside>

      {/* Formulário */}
      <main className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <Logo size="md" className="mb-10 lg:hidden" />
          {children}
        </div>
      </main>
    </div>
  );
}
