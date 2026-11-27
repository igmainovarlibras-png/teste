"use server";

import { refresh } from "next/cache";
import type { AcaoState } from "@/lib/acao";
import { requireAdmin } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/campaigns/arquivos";
import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { DESTINO_ACAO, exigeMotivo, type AcaoAvaliacao } from "./status";

/**
 * AVALIAR PUBLICAÇÃO (só admin, só no servidor).
 * A regra de verdade é a função do banco admin_avaliar_publicacao:
 * confere de novo se é admin, as transições permitidas, o motivo
 * obrigatório, registra quem e quando, e grava o histórico.
 * Aprovar NÃO gera ganho.
 */

const SUCESSO: Record<AcaoAvaliacao, string> = {
  analisar: "Publicação marcada como em análise.",
  aprovar: "Publicação aprovada. Os ganhos só serão calculados quando as visualizações forem verificadas.",
  reprovar: "Publicação reprovada. O editor já pode ver o motivo.",
  invalidar: "Publicação removida/invalidada. O editor já pode ver o motivo.",
  reabrir: "Análise reaberta: a publicação voltou para a fila.",
};

export async function avaliarPublicacao(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  await requireAdmin();

  const id = String(fd.get("id") ?? "");
  const acao = String(fd.get("acao") ?? "") as AcaoAvaliacao;
  const motivo = String(fd.get("motivo") ?? "").trim();
  const destino = DESTINO_ACAO[acao];
  if (!destino) return { message: "Ação desconhecida.", tentativa };
  if (exigeMotivo(acao) && motivo.length < 5) {
    return { message: "Escreva o motivo (pelo menos 5 caracteres). O editor vai ver essa explicação.", tentativa };
  }
  if (motivo.length > 500) return { message: "Use no máximo 500 caracteres no motivo.", tentativa };
  if (isDemoMode) return { ok: true, message: `Modo demonstração: nada foi salvo. (${SUCESSO[acao]})`, tentativa };
  if (!UUID_RE.test(id)) return { message: "Publicação não encontrada.", tentativa };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_avaliar_publicacao", {
    p_publicacao_id: id,
    p_novo_status: destino,
    p_motivo: exigeMotivo(acao) ? motivo : null,
  });
  if (error) {
    console.warn(`[admin/validação] avaliar · code=${error.code ?? "?"}`);
    const msg = error.code === "22023" || error.code === "42501" ? error.message : "Não foi possível salvar. Tente de novo.";
    return { message: msg, tentativa };
  }
  refresh();
  return { ok: true, message: SUCESSO[acao], tentativa };
}
