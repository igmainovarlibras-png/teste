/**
 * Variáveis de ambiente públicas (seguras para o navegador).
 * A chave "publishable"/"anon" do Supabase é pública por design:
 * quem protege os dados são as regras RLS do banco.
 *
 * NUNCA coloque a service_role key em variável NEXT_PUBLIC_.
 */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  "";

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

/**
 * Modo demonstração: liga sozinho quando o Supabase ainda não foi
 * configurado. Nele só existem dados fictícios — nada é salvo.
 * Assim que as variáveis do Supabase existirem, ele desliga.
 */
const forceDemoInDev =
  process.env.NODE_ENV !== "production" && process.env.LABIA_FORCE_DEMO === "1";

/**
 * Em desenvolvimento, `npm run dev:demo` força o modo demonstração mesmo com
 * o Supabase configurado — serve para testar telas com os perfis de teste.
 * Em produção isso NUNCA liga.
 */
export const isDemoMode = forceDemoInDev || !isSupabaseConfigured;

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";
