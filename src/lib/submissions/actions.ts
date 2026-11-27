"use server";

import { refresh } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { buscarCampanha, minhasParticipacoes, motivoFechada } from "@/lib/campaigns/data";
import { createClient } from "@/lib/supabase/server";
import { validarLinkPublicacao, type RedeSocial } from "./links";

/**
 * ENVIAR PUBLICAÇÃO (editor).
 * Gratuito para todo editor logado.
 * 1ª barreira: este servidor confere participação, campanha, rede aceita e o formato do link.
 * 2ª barreira: o banco (RLS + regras) recusa tudo isso de novo, impede o
 *              mesmo vídeo duas vezes e grava a situação "aguardando".
 */

type Campo = "campanha" | "rede" | "link" | "titulo";

export type EnviarState = {
  status?: "ok" | "erro";
  message?: string;
  errors?: Partial<Record<Campo, string>>;
  values?: Record<Campo, string>;
  tentativa?: number;
};

const REDES: RedeSocial[] = ["tiktok", "instagram", "youtube"];

export async function enviarPublicacao(_prev: EnviarState, fd: FormData): Promise<EnviarState> {
  const tentativa = Date.now();
  const user = await requireUser();
  const values = {
    campanha: String(fd.get("campanha") ?? ""),
    rede: String(fd.get("rede") ?? ""),
    link: String(fd.get("link") ?? "").trim(),
    titulo: String(fd.get("titulo") ?? "").trim().replace(/\s+/g, " "),
  };

  const errors: EnviarState["errors"] = {};
  if (values.titulo.length < 2) errors.titulo = "Dê um título ou identificação para o vídeo.";
  else if (values.titulo.length > 150) errors.titulo = "Use no máximo 150 caracteres.";

  const rede = REDES.find((r) => r === values.rede);
  if (!rede) errors.rede = "Escolha a rede social.";

  const link = rede ? validarLinkPublicacao(rede, values.link) : null;
  if (link && !link.ok) errors.link = link.erro;

  const campanha = values.campanha ? await buscarCampanha(values.campanha) : null;
  if (!campanha) {
    errors.campanha = "Escolha uma campanha.";
  } else {
    const participacao = (await minhasParticipacoes()).get(campanha.id);
    const motivo = motivoFechada(campanha);
    if (participacao?.situacao !== "ativa") errors.campanha = "Você não participa desta campanha.";
    else if (motivo) errors.campanha = `Esta campanha não está recebendo publicações. ${motivo}`;
    else if (rede && !campanha.redes.includes(rede)) errors.rede = "Esta campanha não aceita publicações dessa rede.";
  }

  if (Object.keys(errors).length > 0 || !link?.ok || !rede || !campanha) {
    return { status: "erro", errors, message: "Confira os campos destacados.", values, tentativa };
  }

  if (user.isDemo) {
    return { status: "ok", message: "Modo demonstração: a publicação passou em todas as checagens, mas nada foi salvo.", tentativa };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("submissions").insert({
    campaign_id: campanha.id,
    user_id: user.id,
    network: rede,
    post_url: link.url,
    title: values.titulo,
  });

  if (error?.code === "23505") {
    return {
      status: "erro",
      errors: { link: "Esta publicação já foi enviada antes (o mesmo vídeo não pode ser enviado duas vezes)." },
      values,
      tentativa,
    };
  }
  if (error?.code === "42501") {
    console.warn("[publicações] envio recusado pelo RLS");
    return {
      status: "erro",
      message: "O envio foi recusado: confira se você participa da campanha e se ela ainda está aberta.",
      values,
      tentativa,
    };
  }
  if (error?.code === "23514") {
    return { status: "erro", errors: { link: "Esse link não é aceito para essa rede social." }, values, tentativa };
  }
  if (error) {
    console.warn(`[publicações] erro ao enviar · code=${error.code ?? "?"}`);
    return { status: "erro", message: "Não foi possível enviar agora. Tente de novo.", values, tentativa };
  }

  refresh();
  return { status: "ok", message: "Publicação enviada! Agora ela aguarda a análise da equipe.", tentativa };
}
