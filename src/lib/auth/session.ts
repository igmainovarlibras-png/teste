import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { DEMO_USERS } from "@/lib/demo/users";
import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { DEMO_ROLE_COOKIE, ROUTES, isDemoPersona, isRole, type DemoPersona, type Role } from "./constants";

/**
 * Camada de acesso à sessão (DAL). Todas as páginas e ações do servidor
 * descobrem "quem é o usuário" SOMENTE por aqui.
 */
export type SessionUser = {
  id: string;
  name: string;
  email: string | null;
  role: Role;
  isDemo: boolean;
  /** Só no modo demonstração: qual perfil de teste está ativo. */
  demoPersona?: DemoPersona;
};

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  // A sessão SEMPRE é lida no momento da requisição, nunca pré-renderizada:
  // o Supabase consulta o relógio (Date.now) para checar se o login expirou,
  // e as telas comparam datas (vencimento da assinatura, prazo da campanha).
  await connection();

  if (isDemoMode) {
    const persona = (await cookies()).get(DEMO_ROLE_COOKIE)?.value;
    return isDemoPersona(persona) ? DEMO_USERS[persona] : null;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || !userId) return null;

  // O papel (editor/admin) vem do BANCO, nunca de algo que o usuário envia.
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", userId)
    .single<{ full_name: string; role: Role }>();
  if (!profile || !isRole(profile.role)) return null;

  return {
    id: userId,
    name: profile.full_name,
    email: typeof data.claims.email === "string" ? data.claims.email : null,
    role: profile.role,
    isDemo: false,
  };
});

/** Exige login. Sem sessão → /entrar. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(ROUTES.login);
  return user;
}

/** Exige administrador. Editor comum → volta para /painel. */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect(ROUTES.editorHome);
  return user;
}
