"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import type { AcaoState } from "@/lib/acao";
import { requireUser } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/campaigns/arquivos";
import { createClient } from "@/lib/supabase/server";
import { BUCKET_COMPROVANTES, validarComprovante } from "./comprovante";
import { parseVisualizacoes } from "./regras";

/**
 * INFORMAR VISUALIZAÇÕES (editor, da própria publicação), com print opcional.
 * Informadas NUNCA contam como válidas — e o print é só evidência: não
 * transforma nada em verificada. O banco confere de novo: dono, situação,
 * intervalo de 6 horas e o próprio arquivo (pasta, tipo e tamanho).
 */
export async function informarVisualizacoes(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  const user = await requireUser();

  const id = String(fd.get("id") ?? "");
  const views = parseVisualizacoes(String(fd.get("views") ?? ""));
  const nota = String(fd.get("nota") ?? "").trim();
  const arquivo = fd.get("comprovante");
  if (views === null) return { message: "Digite só o número de visualizações (ex.: 12.500).", tentativa };
  if (nota.length > 500) return { message: "Use no máximo 500 caracteres na observação.", tentativa };

  // Print (opcional): tamanho, tipo e CONTEÚDO conferidos aqui no servidor.
  let print: { bytes: Uint8Array; tipo: string; extensao: string } | null = null;
  if (arquivo instanceof File && arquivo.size > 0) {
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    const r = validarComprovante({ tamanho: arquivo.size, tipoDeclarado: arquivo.type, inicio: bytes.subarray(0, 16) });
    if (!r.ok) return { message: r.erro, tentativa };
    print = { bytes, tipo: r.tipo, extensao: r.extensao };
  }

  if (user.isDemo) {
    return {
      ok: true,
      message: `Modo demonstração: nada foi salvo.${print ? " O print passou na conferência de tipo e tamanho." : ""}`,
      tentativa,
    };
  }
  if (!UUID_RE.test(id)) return { message: "Publicação não encontrada.", tentativa };

  const supabase = await createClient();
  let caminho: string | null = null;
  if (print) {
    caminho = `${user.id}/${id}/${randomUUID()}.${print.extensao}`;
    const { error: erroEnvio } = await supabase.storage
      .from(BUCKET_COMPROVANTES)
      .upload(caminho, print.bytes, { contentType: print.tipo, upsert: false });
    if (erroEnvio) {
      console.warn("[visualizações] print recusado pelo armazenamento");
      return { message: "Não foi possível guardar o print. Confira se a publicação é sua e tente de novo.", tentativa };
    }
  }

  const { error } = await supabase.rpc("informar_visualizacoes", {
    p_publicacao_id: id,
    p_views: views,
    p_observacao: nota || null,
    p_comprovante: caminho,
  });
  if (error) {
    // Não deixa arquivo solto: um print que não virou leitura pode ser apagado pelo dono.
    if (caminho) await supabase.storage.from(BUCKET_COMPROVANTES).remove([caminho]);
    console.warn(`[visualizações] informar · code=${error.code ?? "?"}`);
    const msg = error.code === "22023" || error.code === "42501" ? error.message : "Não foi possível registrar. Tente de novo.";
    return { message: msg, tentativa };
  }
  refresh();
  return {
    ok: true,
    message: caminho ? "Visualizações e print enviados. A equipe vai conferir." : "Visualizações informadas. A equipe vai conferir.",
    tentativa,
  };
}
