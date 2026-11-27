import { Megaphone } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Capa da campanha (16:9). A imagem vem de um link TEMPORÁRIO do bucket
 * privado — por isso <img> comum, sem o otimizador de imagens do Next.
 * Sem capa: um fundo dourado discreto com o ícone de campanha.
 */
export function CampaignCover({
  url,
  nome,
  className,
  priority = false,
}: {
  url: string | null;
  nome: string;
  className?: string;
  priority?: boolean;
}) {
  return (
    <div className={cn("relative aspect-video overflow-hidden bg-ink-900", className)}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- link assinado e temporário do Storage privado
        <img
          src={url}
          alt={`Capa da campanha ${nome}`}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          aria-hidden
          className="flex h-full w-full items-center justify-center bg-[radial-gradient(ellipse_at_top,_var(--color-gold-900),_var(--color-ink-900)_70%)]"
        >
          <Megaphone className="h-8 w-8 text-gold-600/70" />
        </div>
      )}
    </div>
  );
}
