"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isDemoMode, SITE_URL } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { DEMO_ROLE_COOKIE, ROUTES, isDemoPersona, safeNextPath } from "./constants";
import { fieldErrors, loginSchema, signupSchema, type FormState } from "./schemas";

/* ------------------------------------------------------------------ */
/* ENTRAR                                                              */
/* ------------------------------------------------------------------ */
export async function entrar(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = {
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    senha: String(formData.get("senha") ?? ""),
  };
  const values = { email: raw.email };

  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };

  if (isDemoMode) {
    return {
      message:
        "Modo demonstração: o Supabase ainda não foi conectado, então nenhuma conta real existe. Use os botões de acesso demonstrativo abaixo.",
      values,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.senha,
  });

  if (error || !data.user) {
    logAuthError("login", error);
    // O Supabase só diz "não confirmado" quando a senha está CERTA, então não revela contas.
    if (error?.code === "email_not_confirmed") {
      return {
        message: "Seu e-mail ainda não foi confirmado. Abra o link que enviamos para a sua caixa de entrada (confira o spam).",
        values,
      };
    }
    if (error?.code === "over_request_rate_limit") {
      return { message: "Muitas tentativas em pouco tempo. Aguarde alguns minutos.", values };
    }
    // Mensagem genérica de propósito: não revela se o e-mail existe.
    return { message: "E-mail ou senha incorretos.", values };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .single<{ role: string }>();

  const next = safeNextPath(formData.get("next"));
  if (profile?.role === "admin") redirect(next ?? ROUTES.adminHome);
  redirect(next && !next.startsWith(ROUTES.adminHome) ? next : ROUTES.editorHome);
}

/* ------------------------------------------------------------------ */
/* CADASTRAR                                                           */
/* ------------------------------------------------------------------ */
export async function cadastrar(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = {
    nome: String(formData.get("nome") ?? ""),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    senha: String(formData.get("senha") ?? ""),
    confirmarSenha: String(formData.get("confirmarSenha") ?? ""),
    termos: formData.get("termos") === "on" ? "on" : "",
  };
  const values = { nome: raw.nome, email: raw.email };

  const parsed = signupSchema.safeParse(raw);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };

  if (isDemoMode) {
    return {
      ok: true,
      message:
        "Cadastro validado em modo demonstração — nenhum dado foi salvo. Conecte o Supabase para criar contas de verdade.",
    };
  }

  const origin = SITE_URL || (await headers()).get("origin") || "";
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.senha,
    options: {
      // O banco SEMPRE cria a conta como "editor". Este campo é só o nome.
      data: { full_name: parsed.data.nome },
      emailRedirectTo: `${origin}/auth/confirmar`,
    },
  });

  if (error) {
    logAuthError("cadastro", error);
    switch (error.code) {
      case "user_already_exists":
      case "email_exists":
        break; // mesma resposta de sucesso (não revela contas existentes)
      case "weak_password":
        return { errors: { senha: "Senha fraca. Use uma combinação mais forte." }, values };
      case "email_address_invalid":
        return { errors: { email: "Este endereço de e-mail não é aceito. Use outro." }, values };
      case "over_email_send_rate_limit":
      case "over_request_rate_limit":
        return { message: "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.", values };
      case "email_address_not_authorized":
        return {
          message: "Não conseguimos enviar o e-mail de confirmação para este endereço. Tente outro e-mail ou fale com o suporte.",
          values,
        };
      case "signup_disabled":
        return { message: "Novos cadastros estão desativados no momento.", values };
      default:
        return { message: "Não foi possível criar a conta agora. Tente novamente em instantes.", values };
    }
  }

  // Mesma resposta para e-mail novo ou já cadastrado (não revela contas existentes).
  return {
    ok: true,
    message:
      "Pronto! Se o e-mail estiver disponível, enviamos um link de confirmação. Confira sua caixa de entrada (e o spam) e depois entre com seu e-mail e senha.",
  };
}

/**
 * Registra no log do SERVIDOR o motivo técnico de uma falha de autenticação.
 * Nunca registra e-mail nem senha — só o código do erro.
 */
function logAuthError(etapa: string, error: { code?: string; status?: number; name?: string } | null) {
  if (!error) return;
  console.warn(`[auth:${etapa}] Supabase recusou · code=${error.code ?? "?"} · status=${error.status ?? "?"} · ${error.name ?? ""}`);
}

/* ------------------------------------------------------------------ */
/* ACESSO DEMONSTRATIVO (só funciona sem Supabase)                     */
/* ------------------------------------------------------------------ */
export async function entrarDemo(formData: FormData): Promise<void> {
  if (!isDemoMode) redirect(ROUTES.login);
  const persona = formData.get("persona");
  if (!isDemoPersona(persona)) redirect(ROUTES.login);

  (await cookies()).set(DEMO_ROLE_COOKIE, persona, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  redirect(persona === "admin" ? ROUTES.adminHome : ROUTES.editorHome);
}

/* ------------------------------------------------------------------ */
/* SAIR                                                                */
/* ------------------------------------------------------------------ */
export async function sair(): Promise<void> {
  if (isDemoMode) {
    (await cookies()).delete(DEMO_ROLE_COOKIE);
  } else {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect(ROUTES.login);
}
