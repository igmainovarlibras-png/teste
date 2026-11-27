"use server";

import { refresh } from "next/cache";
import type { AcaoState } from "@/lib/acao";
import { requireAdmin } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/campaigns/arquivos";
import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { parseVisualizacoes } from "./regras";

/**
 * REGISTRAR VISUALIZAÇÕES CONFERIDAS (só admin).
 * O banco confere de novo: admin, publicação aprovada, válidas ≤ total e
 * explicação obrigatória. Não calcula nem libera ganho nenhum.
 */
export async function registrarVisualizacoes(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  await requireAdmin();

  const id = String(fd.get("id") ?? "");
  const total = parseVisualizacoes(String(fd.get("total") ?? ""));
  const textoValidas = String(fd.get("validas") ?? "").trim();
  const validas = textoValidas === "" ? total : parseVisualizacoes(textoValidas);
  const nota = String(fd.get("nota") ?? "").trim();

  if (total === null) return { message: "Digite o total de visualizações que você viu no post (ex.: 12.500).", tentativa };
  if (validas === null) return { message: "Digite as visualizações válidas só com números, ou deixe em branco.", tentativa };
  if (validas > total) return { message: "As visualizações válidas não podem passar do total.", tentativa };
  if (nota.length < 10) return { message: "Explique como você conferiu (pelo menos 10 caracteres).", tentativa };
  if (nota.length > 500) return { message: "Use no máximo 500 caracteres na explicação.", tentativa };
  if (isDemoMode) return { ok: true, message: "Modo demonstração: nada foi salvo.", tentativa };
  if (!UUID_RE.test(id)) return { message: "Publicação não encontrada.", tentativa };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_registrar_visualizacoes", {
    p_publicacao_id: id,
    p_views_total: total,
    p_views_validas: validas,
    p_observacao: nota,
  });
  if (error) {
    console.warn(`[admin/visualizações] registrar · code=${error.code ?? "?"}`);
    // 23514 = regra do banco (ex.: campanha encerrada não recebe conferência nova).
    const msg =
      error.code === "22023" || error.code === "42501" || error.code === "23514"
        ? error.message
        : "Não foi possível registrar. Tente de novo.";
    return { message: msg, tentativa };
  }
  refresh();
  return { ok: true, message: "Conferência registrada no histórico.", tentativa };
}

/**
 * RESOLVER DIVERGÊNCIA entre conferência manual e API (só admin).
 * O admin escolhe UMA leitura (nunca a soma) e justifica. O banco confere:
 * admin, não é a própria publicação, divergência aberta e leitura válida.
 * A decisão fica no histórico e não pode ser apagada nem editada.
 */
export async function resolverDivergencia(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  await requireAdmin();

  const id = String(fd.get("id") ?? "");
  const leitura = Number(fd.get("leitura") ?? "");
  const justificativa = String(fd.get("justificativa") ?? "").trim();

  if (!Number.isSafeInteger(leitura) || leitura <= 0) return { message: "Escolha qual leitura vale.", tentativa };
  if (justificativa.length < 10) return { message: "Explique por que esta leitura vale (pelo menos 10 caracteres).", tentativa };
  if (justificativa.length > 500) return { message: "Use no máximo 500 caracteres na justificativa.", tentativa };
  if (isDemoMode) return { ok: true, message: "Modo demonstração: nada foi salvo.", tentativa };
  if (!UUID_RE.test(id)) return { message: "Publicação não encontrada.", tentativa };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_resolver_divergencia", {
    p_publicacao: id,
    p_leitura: leitura,
    p_justificativa: justificativa,
  });
  if (error) {
    console.warn(`[admin/visualizações] resolver divergência · code=${error.code ?? "?"}`);
    const msg = error.code === "22023" || error.code === "42501" ? error.message : "Não foi possível salvar a decisão. Tente de novo.";
    return { message: msg, tentativa };
  }
  refresh();
  return { ok: true, message: "Decisão registrada no histórico.", tentativa };
}
