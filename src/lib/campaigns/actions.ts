"use server";

import { refresh } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { buscarCampanha, motivoFechada } from "./data";

export type ParticiparState = {
  status?: "ok" | "indisponivel" | "erro";
  message?: string;
  /** muda a cada envio (para a tela reagir mesmo com a mesma mensagem) */
  tentativa?: number;
};

/**
 * Botão "Participar da campanha" — gratuito para todo editor logado.
 * O banco (RLS) confere de novo: o próprio usuário, campanha aberta, no prazo e com orçamento.
 */
export async function participarDaCampanha(_prev: ParticiparState, formData: FormData): Promise<ParticiparState> {
  const tentativa = Date.now();
  const user = await requireUser();
  const campanhaId = String(formData.get("campanhaId") ?? "");

  const campanha = await buscarCampanha(campanhaId);
  if (!campanha) return { status: "erro", message: "Campanha não encontrada.", tentativa };
  // Aberta = publicada, dentro do prazo e com orçamento (o banco confere as mesmas regras).
  const motivo = motivoFechada(campanha);
  if (motivo) {
    return { status: "indisponivel", message: `Esta campanha não está aceitando novos participantes. ${motivo}`, tentativa };
  }

  if (user.isDemo) {
    return {
      status: "ok",
      message: "Participação confirmada em modo demonstração — nada foi salvo.",
      tentativa,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("campaign_participants").insert({ campaign_id: campanha.id, user_id: user.id });

  if (error?.code === "23505") {
    refresh();
    return { status: "ok", message: "Você já participa desta campanha.", tentativa };
  }
  if (error?.code === "42501") {
    // O banco recusou (ex.: a campanha fechou ou o orçamento acabou entre a checagem e o envio).
    console.warn("[participar] recusado pelo RLS (campanha fechada ou sem orçamento)");
    return { status: "indisponivel", message: "Esta campanha acabou de fechar para novos participantes.", tentativa };
  }
  if (error) {
    console.warn(`[participar] erro · code=${error.code ?? "?"}`);
    return { status: "erro", message: "Não foi possível confirmar sua participação. Tente de novo.", tentativa };
  }

  refresh();
  return { status: "ok", message: "Pronto! Você está participando desta campanha.", tentativa };
}
