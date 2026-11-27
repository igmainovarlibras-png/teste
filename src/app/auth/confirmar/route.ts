import type { EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { ROUTES } from "@/lib/auth/constants";
import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

const TIPOS_ACEITOS: EmailOtpType[] = ["signup", "email", "recovery", "email_change"];

/**
 * Link de confirmação de e-mail enviado pelo Supabase após o cadastro.
 * Aceita os dois formatos que o Supabase pode mandar:
 *  - ?token_hash=...&type=email  (modelo de e-mail recomendado; funciona em qualquer navegador)
 *  - ?code=...                   (modelo padrão; o Supabase já confirmou o e-mail antes de mandar o código)
 * E também o caso de erro:
 *  - ?error_code=otp_expired     (link vencido ou já usado)
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;
  const code = params.get("code");
  const errorCode = params.get("error_code");

  if (isDemoMode) redirect(ROUTES.login);

  if (errorCode) {
    console.warn(`[auth:confirmar] link recusado pelo Supabase · code=${errorCode}`);
    redirect(`${ROUTES.login}?erro=confirmacao`);
  }

  const supabase = await createClient();

  if (tokenHash && type && TIPOS_ACEITOS.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) redirect(ROUTES.editorHome);
    console.warn(`[auth:confirmar] verifyOtp falhou · code=${error.code ?? "?"}`);
    redirect(`${ROUTES.login}?erro=confirmacao`);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) redirect(ROUTES.editorHome);
    // O Supabase só gera este código DEPOIS de confirmar o e-mail. Se a troca falhou,
    // quase sempre o link foi aberto em outro navegador: a conta já está confirmada,
    // só não dá para abrir a sessão automaticamente aqui.
    console.warn(`[auth:confirmar] troca de código falhou (outro navegador?) · code=${error.code ?? "?"}`);
    redirect(`${ROUTES.login}?confirmado=1`);
  }

  redirect(`${ROUTES.login}?erro=confirmacao`);
}
