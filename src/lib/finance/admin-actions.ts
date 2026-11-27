"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import type { AcaoState } from "@/lib/acao";
import { requireAdmin } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/campaigns/arquivos";
import { isDemoMode } from "@/lib/env";
import { formatBRL } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { BUCKET_COMPROVANTES_SAQUE, validarComprovanteSaque } from "./comprovante";
import { parseReais } from "./regras";

/**
 * AÇÕES FINANCEIRAS DO ADMIN. Toda regra de verdade mora no banco
 * (admin_gerar_ganhos, admin_aprovar_ganhos, admin_cancelar_ganho,
 * admin_ajustar_saldo, admin_pagar_saque, admin_recusar_saque): ele confere de
 * novo se é admin, se não é o próprio dinheiro, orçamento, limites e duplicidade.
 * NENHUMA ação aqui move dinheiro de verdade: o Pix é feito fora do app.
 */

function mensagemDoBanco(error: { code?: string; message?: string } | null): string {
  if (error?.code === "22023" || error?.code === "42501") return error.message ?? "Não foi possível concluir.";
  if (error?.code === "23514") return "O banco recusou: isso quebraria uma regra de segurança (orçamento, limite ou saldo).";
  return "Não foi possível concluir. Tente de novo.";
}

export async function gerarGanhos(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  await requireAdmin();
  const campanha = String(fd.get("campanha") ?? "");
  if (isDemoMode) return { ok: true, message: "Modo demonstração: nada foi calculado nem salvo.", tentativa };
  // (campanha vazia = todas)
  if (campanha && !UUID_RE.test(campanha)) return { message: "Campanha não encontrada.", tentativa };

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("admin_gerar_ganhos", { p_campanha: campanha || null })
    .single<{ gerados: number; valor_total: number; sem_gerar: number }>();
  if (error || !data) {
    console.warn(`[admin/ganhos] gerar · code=${error?.code ?? "?"}`);
    return { message: mensagemDoBanco(error), tentativa };
  }
  refresh();
  if (Number(data.gerados) === 0) {
    return { ok: true, message: "Nenhum ganho novo: nenhuma publicação tem views verificadas novas para calcular.", tentativa };
  }
  return {
    ok: true,
    message: `${data.gerados} ganho(s) calculado(s): ${formatBRL(Number(data.valor_total))} reservados como PENDENTES. Revise e aprove abaixo.`,
    tentativa,
  };
}

export async function aprovarGanhos(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  await requireAdmin();
  const marcados = fd.getAll("ids").map(String);
  if (marcados.length === 0) return { message: "Marque pelo menos um ganho para aprovar.", tentativa };
  if (marcados.length > 500) return { message: "Aprove no máximo 500 ganhos por vez.", tentativa };
  if (isDemoMode) return { ok: true, message: "Modo demonstração: nada foi aprovado.", tentativa };
  const ids = marcados.filter((id) => UUID_RE.test(id));
  if (ids.length !== marcados.length) return { message: "Ganho não encontrado. Atualize a página.", tentativa };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_aprovar_ganhos", { p_ids: ids });
  if (error) {
    console.warn(`[admin/ganhos] aprovar · code=${error.code ?? "?"}`);
    return { message: mensagemDoBanco(error), tentativa };
  }
  refresh();
  return { ok: true, message: `${Number(data ?? 0)} ganho(s) aprovado(s) e creditado(s) no saldo dos editores.`, tentativa };
}

export async function cancelarGanho(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  await requireAdmin();
  const id = String(fd.get("id") ?? "");
  const motivo = String(fd.get("motivo") ?? "").trim();
  if (motivo.length < 5) return { message: "Escreva o motivo (pelo menos 5 caracteres).", tentativa };
  if (motivo.length > 500) return { message: "Use no máximo 500 caracteres.", tentativa };
  if (isDemoMode) return { ok: true, message: "Modo demonstração: nada foi salvo.", tentativa };
  if (!UUID_RE.test(id)) return { message: "Ganho não encontrado.", tentativa };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_cancelar_ganho", { p_id: id, p_motivo: motivo });
  if (error) {
    console.warn(`[admin/ganhos] cancelar · code=${error.code ?? "?"}`);
    return { message: mensagemDoBanco(error), tentativa };
  }
  refresh();
  return { ok: true, message: "Ganho cancelado. O valor voltou para o orçamento da campanha.", tentativa };
}

export async function ajustarSaldo(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  await requireAdmin();
  const editor = String(fd.get("editor") ?? "");
  const sinal = String(fd.get("sinal") ?? "");
  const valor = parseReais(String(fd.get("valor") ?? ""));
  const motivo = String(fd.get("motivo") ?? "").trim();
  const chave = String(fd.get("chave") ?? "");

  if (!editor) return { message: "Escolha o editor.", tentativa };
  if (sinal !== "credito" && sinal !== "debito") return { message: "Escolha se o ajuste soma ou desconta.", tentativa };
  if (valor === null || valor <= 0) return { message: "Digite o valor em reais (ex.: 15,00).", tentativa };
  if (motivo.length < 10) return { message: "Explique o motivo (pelo menos 10 caracteres). O editor vai ver no extrato.", tentativa };
  if (motivo.length > 500) return { message: "Use no máximo 500 caracteres.", tentativa };
  if (!UUID_RE.test(chave)) return { message: "Envio inválido. Atualize a página e tente de novo.", tentativa };
  if (isDemoMode) return { ok: true, message: "Modo demonstração: nada foi salvo.", tentativa };
  if (!UUID_RE.test(editor)) return { message: "Editor não encontrado.", tentativa };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_ajustar_saldo", {
    p_editor: editor,
    p_valor: sinal === "debito" ? -valor : valor,
    p_motivo: motivo,
    p_chave: chave,
  });
  if (error) {
    console.warn(`[admin/ganhos] ajuste · code=${error.code ?? "?"}`);
    return { message: mensagemDoBanco(error), tentativa };
  }
  refresh();
  return {
    ok: true,
    message: `Ajuste de ${sinal === "debito" ? "−" : "+"}${formatBRL(valor)} registrado no extrato do editor.`,
    tentativa,
  };
}

export async function pagarSaque(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  await requireAdmin();
  const id = String(fd.get("id") ?? "");
  const editor = String(fd.get("editor") ?? "");
  const referencia = String(fd.get("referencia") ?? "").trim();
  const arquivo = fd.get("comprovante");

  if (referencia.length < 6 || referencia.length > 100) {
    return { message: "Digite o código do Pix (ID da transação, de 6 a 100 caracteres).", tentativa };
  }
  let prova: { bytes: Uint8Array; tipo: string; extensao: string } | null = null;
  if (arquivo instanceof File && arquivo.size > 0) {
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    const r = validarComprovanteSaque({ tamanho: arquivo.size, tipoDeclarado: arquivo.type, inicio: bytes.subarray(0, 16) });
    if (!r.ok) return { message: r.erro, tentativa };
    prova = { bytes, tipo: r.tipo, extensao: r.extensao };
  }
  if (isDemoMode) return { ok: true, message: "Modo demonstração: nada foi salvo.", tentativa };
  if (!UUID_RE.test(id) || !UUID_RE.test(editor)) return { message: "Saque não encontrado.", tentativa };

  const supabase = await createClient();
  let caminho: string | null = null;
  if (prova) {
    caminho = `${editor}/${id}/${randomUUID()}.${prova.extensao}`;
    const { error: erroEnvio } = await supabase.storage
      .from(BUCKET_COMPROVANTES_SAQUE)
      .upload(caminho, prova.bytes, { contentType: prova.tipo, upsert: false });
    if (erroEnvio) {
      console.warn("[admin/saques] comprovante recusado pelo armazenamento");
      return { message: "Não foi possível guardar o comprovante. Confira se o saque ainda está em aberto.", tentativa };
    }
  }

  const { error } = await supabase.rpc("admin_pagar_saque", { p_id: id, p_referencia: referencia, p_comprovante: caminho });
  if (error) {
    if (caminho) await supabase.storage.from(BUCKET_COMPROVANTES_SAQUE).remove([caminho]);
    console.warn(`[admin/saques] pagar · code=${error.code ?? "?"}`);
    return { message: mensagemDoBanco(error), tentativa };
  }
  refresh();
  return { ok: true, message: "Pagamento registrado. O editor já vê o código do Pix no histórico.", tentativa };
}

export async function recusarSaque(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  await requireAdmin();
  const id = String(fd.get("id") ?? "");
  const motivo = String(fd.get("motivo") ?? "").trim();
  if (motivo.length < 5) return { message: "Escreva o motivo (pelo menos 5 caracteres). O editor vai ver.", tentativa };
  if (motivo.length > 500) return { message: "Use no máximo 500 caracteres.", tentativa };
  if (isDemoMode) return { ok: true, message: "Modo demonstração: nada foi salvo.", tentativa };
  if (!UUID_RE.test(id)) return { message: "Saque não encontrado.", tentativa };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_recusar_saque", { p_id: id, p_motivo: motivo });
  if (error) {
    console.warn(`[admin/saques] recusar · code=${error.code ?? "?"}`);
    return { message: mensagemDoBanco(error), tentativa };
  }
  refresh();
  return { ok: true, message: "Saque recusado. O valor voltou para o saldo do editor.", tentativa };
}
