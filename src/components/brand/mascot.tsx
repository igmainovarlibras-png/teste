import { useId } from "react";

type MascotProps = {
  className?: string;
  /** Texto para leitores de tela. Vazio = decorativo. */
  title?: string;
};

/**
 * Mascote "Lábia": cachorro de olhar firme, sobrancelha levantada,
 * sorriso de canto e coleira dourada. SVG puro, escala sem perder qualidade.
 */
export function Mascot({ className, title = "" }: MascotProps) {
  const id = useId().replace(/:/g, "");
  const gold = `gold-${id}`;
  const head = `head-${id}`;

  return (
    <svg
      viewBox="0 0 64 68"
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title || undefined}
    >
      <defs>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f8e7b0" />
          <stop offset="50%" stopColor="#e5b94e" />
          <stop offset="100%" stopColor="#a97c22" />
        </linearGradient>
        <linearGradient id={head} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2a2a33" />
          <stop offset="100%" stopColor="#121217" />
        </linearGradient>
      </defs>

      {/* Orelhas */}
      <path d="M16 25 L7 5 L26 13 Z" fill={`url(#${gold})`} />
      <path d="M48 25 L57 5 L38 13 Z" fill={`url(#${gold})`} />
      <path d="M16.5 21 L11.5 10 L22 14.5 Z" fill="#18181e" />
      <path d="M47.5 21 L52.5 10 L42 14.5 Z" fill="#18181e" />

      {/* Cabeça */}
      <path
        d="M14 24 C14 15 22 10 32 10 C42 10 50 15 50 24 L50 35 C50 47 42 55 32 55 C22 55 14 47 14 35 Z"
        fill={`url(#${head})`}
        stroke={`url(#${gold})`}
        strokeWidth="1.6"
      />

      {/* Sobrancelhas: uma franzida, outra levantada (personalidade) */}
      <path d="M20 23.5 L29 26" stroke={`url(#${gold})`} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M35 24.5 L44 20.5" stroke={`url(#${gold})`} strokeWidth="2.4" strokeLinecap="round" />

      {/* Olhos */}
      <ellipse cx="25" cy="30.5" rx="2.6" ry="2.9" fill="#f1d27e" />
      <ellipse cx="39" cy="29.5" rx="2.6" ry="3.1" fill="#f1d27e" />
      <circle cx="25.8" cy="30.8" r="1.1" fill="#07070a" />
      <circle cx="39.8" cy="29.9" r="1.1" fill="#07070a" />

      {/* Focinho */}
      <ellipse cx="32" cy="42" rx="10.5" ry="8.2" fill="#0d0d11" stroke="#3a3a45" strokeWidth="0.8" />
      <path
        d="M27.4 37.2 Q32 35.2 36.6 37.2 Q36.2 40.6 32 41.6 Q27.8 40.6 27.4 37.2 Z"
        fill={`url(#${gold})`}
      />

      {/* Sorriso de canto (a "lábia") */}
      <path
        d="M32 41.6 L32 44 M32 44 Q29.4 46 27 44.6 M32 44 Q36.4 47.2 40 43"
        stroke="#e5b94e"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />

      {/* Coleira e plaquinha */}
      <path d="M19 51 Q32 59 45 51 L46.2 55 Q32 63.5 17.8 55 Z" fill={`url(#${gold})`} />
      <circle cx="32" cy="62" r="3.6" fill={`url(#${gold})`} stroke="#6f5217" strokeWidth="0.8" />
      <path d="M30.4 61 L30.4 63.4 L33.6 63.4" stroke="#2a200b" strokeWidth="1" fill="none" strokeLinecap="round" />
    </svg>
  );
}
