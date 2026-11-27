"use server";

import { refresh } from "next/cache";
import type { AcaoState } from "@/lib/acao";
import { requireUser } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/campaigns/arquivos";
import { createClient } from "@/lib/supabase/server";
import { formatBRL } from "@/lib/format";
import { SAQUE_MINIMO_CENTAVOS, ehTipoChavePix, normalizarChavePix, parseReais } from "./regras";

/**
 * SAQUES DO EDITOR. O banco confere tudo de novo: valor mínimo, saldo,
 * chave Pix, um pedido por vez e clique duplo. O valor sai do saldo na hora
 * e volta se a equipe recusar ou se o editor cancelar.
 */

export type SaqueState = AcaoState & { errors?: Partial<Record<"valor" | "tipo" | "chave", string>> };

function mensagemDoBanco(error: { code?: string; message?: string } | null): string {
  if (error?.code === "22023" || error?.code === "42501") return error.message ?? "Não foi possível concluir.";
  return "Não foi possível concluir. Tente de novo.";
}

export async function solicitarSaque(_prev: SaqueState, fd: FormData): Promise<SaqueState> {
  const tentativa = Date.now();
  const user = await requireUser();

  const valor = parseReais(String(fd.get("valor") ?? ""));
  const tipo = String(fd.get("tipo") ?? "");
  const chaveDigitada = String(fd.get("chave") ?? "");
  const idem = String(fd.get("idem") ?? "");

  const errors: SaqueState["errors"] = {};
  if (valor === null) errors.valor = "Digite o valor em reais (ex.: 50,00).";
  else if (valor < SAQUE_MINIMO_CENTAVOS) errors.valor = `O valor mínimo é ${formatBRL(SAQUE_MINIMO_CENTAVOS)}.`;
  if (!ehTipoChavePix(tipo)) errors.tipo = "Escolha o tipo da chave Pix.";
  else if (!normalizarChavePix(tipo, chaveDigitada)) errors.chave = "Chave Pix inválida para o tipo escolhido.";
  if (Object.keys(errors).length > 0) return { errors, message: "Confira os campos destacados.", tentativa };
  if (!UUID_RE.test(idem)) return { message: "Envio inválido. Atualize a página e tente de novo.", tentativa };

  if (user.isDemo) return { ok: true, message: "Modo demonstração: o pedido seria enviado, mas nada foi salvo.", tentativa };

  const supabase = await createClient();
  const { error } = await supabase.rpc("solicitar_saque", {
    p_valor: valor,
    p_tipo: tipo,
    p_chave: chaveDigitada,
    p_idempotencia: idem,
  });
  if (error) {
    console.warn(`[saques] solicitar · code=${error.code ?? "?"}`);
    return { message: mensagemDoBanco(error), tentativa };
  }
  refresh();
  return {
    ok: true,
    message: `Pedido de ${formatBRL(valor as number)} enviado. A equipe faz o Pix e você vê o comprovante aqui.`,
    tentativa,
  };
}

export async function cancelarSaque(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  if (user.isDemo) return { ok: true, message: "Modo demonstração: nada foi salvo.", tentativa };
  if (!UUID_RE.test(id)) return { message: "Pedido não encontrado.", tentativa };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_saque", { p_id: id });
  if (error) {
    console.warn(`[saques] cancelar · code=${error.code ?? "?"}`);
    return { message: mensagemDoBanco(error), tentativa };
  }
  refresh();
  return { ok: true, message: "Pedido cancelado. O valor voltou para o seu saldo.", tentativa };
}
