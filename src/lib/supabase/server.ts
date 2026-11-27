import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/env";

/**
 * Cliente Supabase para Server Components, Server Actions e Route Handlers.
 * Age em nome do usuário logado — as regras RLS do banco valem normalmente.
 */
export async function createClient() {
  if (!isSupabaseConfigured) {
    throw new Error("Supabase não configurado. Preencha .env.local (veja .env.example).");
  }
  const cookieStore = await cookies();

  return createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Components não podem gravar cookies. Tudo bem:
          // o proxy (src/proxy.ts) já renova a sessão a cada requisição.
        }
      },
    },
  });
}
