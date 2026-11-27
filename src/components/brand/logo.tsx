import { BRAND } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { Mascot } from "./mascot";

type LogoProps = {
  className?: string;
  /** Mostra "por Lábia de Cachorro" abaixo do nome. */
  withCompany?: boolean;
  size?: "sm" | "md" | "lg";
};

const sizes = {
  sm: { mascot: "h-8 w-8", text: "text-base", company: "text-[10px]" },
  md: { mascot: "h-10 w-10", text: "text-lg", company: "text-[11px]" },
  lg: { mascot: "h-14 w-14", text: "text-2xl", company: "text-xs" },
};

export function Logo({ className, withCompany = true, size = "md" }: LogoProps) {
  const s = sizes[size];
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <Mascot className={cn(s.mascot, "shrink-0 drop-shadow-[0_4px_12px_rgba(212,160,50,0.35)]")} />
      <div className="leading-none">
        <p className={cn("font-display font-extrabold tracking-[0.12em]", s.text)}>
          <span className="text-gold-gradient">{BRAND.platformFirst}</span>{" "}
          <span className="text-ink-100">{BRAND.platformSecond}</span>
        </p>
        {withCompany && (
          <p className={cn("mt-1 whitespace-nowrap uppercase tracking-[0.16em] text-ink-400", s.company)}>
            por {BRAND.company}
          </p>
        )}
      </div>
    </div>
  );
}
