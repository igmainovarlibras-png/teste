import { NextResponse, type NextRequest } from "next/server";
import { DEMO_ROLE_COOKIE, PROTECTED_PREFIXES, ROUTES, isDemoPersona } from "@/lib/auth/constants";
import { isDemoMode } from "@/lib/env";
import { updateSession } from "@/lib/supabase/proxy";

/**
 * Porteiro da aplicação (roda antes de cada página):
 * 1. Renova a sessão do Supabase.
 * 2. Quem não está logado e tenta abrir /painel ou /admin → vai para /entrar.
 * 3. Quem já está logado e abre /entrar ou /cadastro → vai para /painel.
 *
 * É uma checagem RÁPIDA e otimista. A checagem definitiva (inclusive se é
 * administrador) acontece de novo no servidor, em src/lib/auth/session.ts.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const isAuthPage = pathname === ROUTES.login || pathname === ROUTES.signup;

  let response: NextResponse;
  let signedIn: boolean;

  if (isDemoMode) {
    response = NextResponse.next({ request });
    signedIn = isDemoPersona(request.cookies.get(DEMO_ROLE_COOKIE)?.value);
  } else {
    ({ response, signedIn } = await updateSession(request));
  }

  if (isProtected && !signedIn) {
    const url = request.nextUrl.clone();
    url.pathname = ROUTES.login;
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return redirectKeepingCookies(url, response);
  }

  if (isAuthPage && signedIn) {
    const url = request.nextUrl.clone();
    url.pathname = ROUTES.editorHome;
    url.search = "";
    return redirectKeepingCookies(url, response);
  }

  return response;
}

/** Ao redirecionar, mantém os cookies de sessão que acabaram de ser renovados. */
function redirectKeepingCookies(url: URL, from: NextResponse) {
  const redirect = NextResponse.redirect(url);
  from.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}

export const config = {
  matcher: [
    // Tudo, exceto arquivos estáticos e imagens.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
