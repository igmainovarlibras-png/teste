export type Role = "editor" | "admin";

/** Cookie usado SOMENTE no modo demonstração (sem Supabase). */
export const DEMO_ROLE_COOKIE = "lc_demo_role";

/** Perfis do modo demonstração (para testar os 3 tipos de acesso sem senha). */
export const DEMO_PERSONAS = ["gratuito", "assinante", "vencido", "admin"] as const;
export type DemoPersona = (typeof DEMO_PERSONAS)[number];

export function isDemoPersona(value: unknown): value is DemoPersona {
  return typeof value === "string" && (DEMO_PERSONAS as readonly string[]).includes(value);
}

export const ROUTES = {
  login: "/entrar",
  signup: "/cadastro",
  editorHome: "/painel",
  adminHome: "/admin",
  campaigns: "/painel/campanhas",
} as const;

export const PROTECTED_PREFIXES = [ROUTES.editorHome, ROUTES.adminHome] as const;

export function isRole(value: unknown): value is Role {
  return value === "editor" || value === "admin";
}

/**
 * Evita "open redirect": só aceita caminhos internos das áreas logadas.
 * Ex.: "/painel" ok · "//site-malicioso.com" bloqueado · "https://..." bloqueado.
 */
export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  const ok = PROTECTED_PREFIXES.some((p) => value === p || value.startsWith(`${p}/`));
  return ok ? value : null;
}
