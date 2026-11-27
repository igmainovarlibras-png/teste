"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { AcaoState } from "@/lib/acao";
import { requireAdmin } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { BUCKET_CAPAS, BUCKET_VIDEOS, ENVIO, UUID_RE, caminhoValido, extensaoSegura, tituloDoArquivo, type TipoEnvio } from "./arquivos";
import { camposEditaveis, lerValores, travaDaCampanha, validarCampanha, type ErrosCampanha, type ValoresCampanha } from "./form";

/**
 * AÇÕES DO PAINEL ADMINISTRATIVO (rodam só no servidor).
 * 1ª barreira: requireAdmin() em TODAS as ações.
 * 2ª barreira: o banco (RLS + regras) recusa quem não é admin e
 *              mudanças proibidas, mesmo que alguém pule esta camada.
 */

export type CampanhaFormState = {
  ok?: boolean;
  message?: string;
  errors?: ErrosCampanha;
  values?: ValoresCampanha;
  tentativa?: number;
};

export type { AcaoState };

type Supabase = Awaited<ReturnType<typeof createClient>>;
type ErroBanco = { code?: string; message?: string } | null;

const DEMO = "Modo demonstração: nada foi salvo.";

/** Erro do banco → frase simples. As regras do banco já falam português. */
function mensagemDoBanco(error: ErroBanco, padrao = "Não foi possível salvar. Tente de novo."): string {
  const msg = error?.message ?? "";
  if (msg.includes("campaigns_budget_not_exceeded"))
    return "O orçamento não pode ficar menor do que o valor já comprometido com ganhos.";
  if (msg.includes("campaigns_limit_within_budget")) return "O limite por editor não pode passar do orçamento.";
  if (msg.includes("campaigns_dates_valid")) return "O encerramento precisa ser depois do início.";
  if (error?.code === "42501") return "Você não tem permissão para fazer isso.";
  if (error?.code === "23514" && msg && !msg.startsWith("new row")) return msg; // regra do banco (em português)
  if (error?.code === "23514") return "Algum valor ficou fora do permitido. Confira os campos.";
  return padrao;
}

function log(onde: string, error: ErroBanco) {
  console.warn(`[admin/${onde}] code=${error?.code ?? "?"}`);
}

/* ================================================================== */
/* Criar / editar                                                      */
/* ================================================================== */

export async function salvarCampanha(_prev: CampanhaFormState, fd: FormData): Promise<CampanhaFormState> {
  const tentativa = Date.now();
  await requireAdmin();

  const id = String(fd.get("id") ?? "");
  const values = lerValores(fd);
  const r = validarCampanha(values);
  if (!r.ok) return { errors: r.erros, values, message: "Confira os campos destacados.", tentativa };
  if (isDemoMode) return { ok: true, values, message: `${DEMO} Os dados estão corretos.`, tentativa };

  const supabase = await createClient();

  // Nova campanha: sempre nasce como RASCUNHO (o banco não aceita outra situação).
  if (!id) {
    const { data, error } = await supabase.from("campaigns").insert(r.dados).select("id").single();
    if (error || !data) {
      log("criar", error);
      return { values, message: mensagemDoBanco(error), tentativa };
    }
    redirect(`/admin/campanhas/${data.id}?criada=1`);
  }

  if (!UUID_RE.test(id)) return { values, message: "Campanha não encontrada.", tentativa };
  const { data: atual } = await supabase
    .from("campaigns")
    .select("status, campaign_participants(count)")
    .eq("id", id)
    .maybeSingle<{ status: string; campaign_participants: { count: number }[] }>();
  if (!atual) return { values, message: "Campanha não encontrada.", tentativa };

  // Respeita as travas (quem já entrou não tem as condições alteradas).
  const trava = travaDaCampanha(atual.status, atual.campaign_participants?.[0]?.count ?? 0);
  const { error } = await supabase.from("campaigns").update(camposEditaveis(r.dados, trava)).eq("id", id);
  if (error) {
    log("editar", error);
    return { values, message: mensagemDoBanco(error), tentativa };
  }
  refresh();
  return { ok: true, values, message: "Alterações salvas.", tentativa };
}

/* ================================================================== */
/* Situação: publicar, pausar, retomar, encerrar                       */
/* ================================================================== */

const ACOES = {
  publicar: { de: ["rascunho"], para: "ativa", ok: "Campanha publicada! Os editores já podem vê-la." },
  pausar: { de: ["ativa"], para: "pausada", ok: "Campanha pausada: ninguém novo entra até você retomar." },
  retomar: { de: ["pausada"], para: "ativa", ok: "Campanha retomada." },
  encerrar: { de: ["ativa", "pausada"], para: "encerrada", ok: "Campanha encerrada." },
} as const;

export async function alterarSituacao(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  await requireAdmin();

  const id = String(fd.get("id") ?? "");
  const acao = ACOES[String(fd.get("acao") ?? "") as keyof typeof ACOES];
  if (!acao) return { message: "Ação desconhecida.", tentativa };
  if (isDemoMode) return { ok: true, message: `${DEMO} (${acao.ok})`, tentativa };
  if (!UUID_RE.test(id)) return { message: "Campanha não encontrada.", tentativa };

  const supabase = await createClient();
  const { data: atual } = await supabase
    .from("campaigns")
    .select("status, ends_at")
    .eq("id", id)
    .maybeSingle<{ status: string; ends_at: string }>();
  if (!atual) return { message: "Campanha não encontrada.", tentativa };
  if (!(acao.de as readonly string[]).includes(atual.status)) {
    return { message: "Essa ação não vale para a situação atual da campanha. Atualize a página.", tentativa };
  }
  if (acao.para === "ativa" && Date.parse(atual.ends_at) <= Date.now()) {
    return { message: "A data de encerramento já passou. Ajuste as datas antes de publicar.", tentativa };
  }

  // Só muda se ninguém mudou antes (evita dois cliques conflitantes).
  const { data, error } = await supabase
    .from("campaigns")
    .update({ status: acao.para })
    .eq("id", id)
    .eq("status", atual.status)
    .select("id");
  if (error || !data?.length) {
    log("situacao", error);
    return { message: mensagemDoBanco(error, "Não foi possível mudar a situação. Atualize a página."), tentativa };
  }
  refresh();
  return { ok: true, message: acao.ok, tentativa };
}

/* ================================================================== */
/* Excluir (somente rascunho — nunca há participantes num rascunho)    */
/* ================================================================== */

async function limparPasta(supabase: Supabase, bucket: string, pasta: string) {
  const { data } = await supabase.storage.from(bucket).list(pasta, { limit: 1000 });
  const caminhos = (data ?? []).map((f) => `${pasta}/${f.name}`);
  if (caminhos.length === 0) return;
  const { error } = await supabase.storage.from(bucket).remove(caminhos);
  if (error) console.warn(`[admin/excluir] arquivos não removidos · bucket=${bucket}`);
}

export async function excluirCampanha(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  await requireAdmin();
  if (isDemoMode) return { ok: true, message: DEMO, tentativa };

  const id = String(fd.get("id") ?? "");
  if (!UUID_RE.test(id)) return { message: "Campanha não encontrada.", tentativa };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("campaigns")
    .delete()
    .eq("id", id)
    .eq("status", "rascunho")
    .select("id");
  if (error || !data?.length) {
    log("excluir", error);
    return {
      message: "Só rascunhos podem ser excluídos. Para tirar uma campanha publicada do ar, use Encerrar.",
      tentativa,
    };
  }
  await limparPasta(supabase, BUCKET_VIDEOS, id);
  await limparPasta(supabase, BUCKET_CAPAS, id);
  redirect("/admin/campanhas?excluida=1");
}

/* ================================================================== */
/* Arquivos: capa e vídeos originais                                   */
/* O arquivo vai DIRETO do navegador para o Storage privado, por um     */
/* link de envio de uso único que o servidor gera só para admin.        */
/* ================================================================== */

export type PrepararEnvioResult = { ok: true; caminho: string; url: string } | { ok: false; message: string };

export async function prepararEnvio(dados: {
  campanhaId: string;
  tipo: TipoEnvio;
  nome: string;
  tamanho: number;
  mime: string;
}): Promise<PrepararEnvioResult> {
  await requireAdmin();
  const regra = ENVIO[dados.tipo];
  if (!regra) return { ok: false, message: "Tipo de arquivo desconhecido." };
  if (isDemoMode) return { ok: false, message: "No modo demonstração não é possível enviar arquivos." };
  if (!UUID_RE.test(dados.campanhaId)) return { ok: false, message: "Campanha não encontrada." };
  if (!regra.aceita(dados.mime)) return { ok: false, message: `Formato não aceito. ${regra.descricao}` };
  if (!(dados.tamanho > 0) || dados.tamanho > regra.maxBytes) {
    return { ok: false, message: `Arquivo grande demais. ${regra.descricao}` };
  }
  const ext = extensaoSegura(dados.nome);
  if (!ext) return { ok: false, message: "O arquivo precisa ter extensão (ex.: .mp4, .jpg)." };

  const supabase = await createClient();
  const { data: campanha } = await supabase.from("campaigns").select("id").eq("id", dados.campanhaId).maybeSingle();
  if (!campanha) return { ok: false, message: "Campanha não encontrada." };

  const caminho = `${dados.campanhaId}/${randomUUID()}.${ext}`;
  const { data, error } = await supabase.storage.from(regra.bucket).createSignedUploadUrl(caminho);
  if (error || !data) {
    console.warn("[admin/envio] não foi possível criar o link de envio");
    return { ok: false, message: "Não foi possível preparar o envio. Tente de novo." };
  }
  return { ok: true, caminho, url: data.signedUrl };
}

/** Confere no Storage se o arquivo realmente chegou (e pega o tamanho real). */
async function arquivoEnviado(supabase: Supabase, bucket: string, caminho: string) {
  const [pasta, nome] = caminho.split("/");
  const { data } = await supabase.storage.from(bucket).list(pasta, { search: nome, limit: 5 });
  const arquivo = (data ?? []).find((f) => f.name === nome);
  if (!arquivo) return null;
  const tamanho = Number((arquivo.metadata as { size?: number } | null)?.size ?? 0);
  return { tamanho: tamanho > 0 ? tamanho : null };
}

export async function registrarVideo(dados: { campanhaId: string; caminho: string; nomeOriginal: string }): Promise<AcaoState> {
  await requireAdmin();
  if (isDemoMode) return { ok: false, message: DEMO };
  if (!caminhoValido(dados.campanhaId, dados.caminho)) return { message: "Envio inválido." };

  const supabase = await createClient();
  const arquivo = await arquivoEnviado(supabase, BUCKET_VIDEOS, dados.caminho);
  if (!arquivo) return { message: "O arquivo não chegou ao armazenamento. Tente enviar de novo." };

  const { error } = await supabase.from("campaign_videos").insert({
    campaign_id: dados.campanhaId,
    title: tituloDoArquivo(dados.nomeOriginal),
    storage_path: dados.caminho,
    size_bytes: arquivo.tamanho,
  });
  if (error) {
    log("video", error);
    await supabase.storage.from(BUCKET_VIDEOS).remove([dados.caminho]); // não deixa arquivo solto
    return { message: mensagemDoBanco(error, "Não foi possível registrar o vídeo.") };
  }
  refresh();
  return { ok: true, message: "Vídeo enviado." };
}

export async function definirCapa(dados: { campanhaId: string; caminho: string }): Promise<AcaoState> {
  await requireAdmin();
  if (isDemoMode) return { ok: false, message: DEMO };
  if (!caminhoValido(dados.campanhaId, dados.caminho)) return { message: "Envio inválido." };

  const supabase = await createClient();
  if (!(await arquivoEnviado(supabase, BUCKET_CAPAS, dados.caminho))) {
    return { message: "A imagem não chegou ao armazenamento. Tente enviar de novo." };
  }
  const { data: atual } = await supabase
    .from("campaigns")
    .select("cover_path")
    .eq("id", dados.campanhaId)
    .maybeSingle<{ cover_path: string | null }>();
  const { error } = await supabase.from("campaigns").update({ cover_path: dados.caminho }).eq("id", dados.campanhaId);
  if (error) {
    log("capa", error);
    await supabase.storage.from(BUCKET_CAPAS).remove([dados.caminho]);
    return { message: mensagemDoBanco(error, "Não foi possível salvar a capa.") };
  }
  if (atual?.cover_path && atual.cover_path !== dados.caminho) {
    await supabase.storage.from(BUCKET_CAPAS).remove([atual.cover_path]); // capa antiga sai do armazenamento
  }
  refresh();
  return { ok: true, message: "Capa atualizada." };
}

export async function removerCapa(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  await requireAdmin();
  if (isDemoMode) return { ok: true, message: DEMO, tentativa };
  const id = String(fd.get("id") ?? "");
  if (!UUID_RE.test(id)) return { message: "Campanha não encontrada.", tentativa };

  const supabase = await createClient();
  const { data: atual } = await supabase
    .from("campaigns")
    .select("cover_path")
    .eq("id", id)
    .maybeSingle<{ cover_path: string | null }>();
  if (!atual?.cover_path) return { ok: true, message: "A campanha já está sem capa.", tentativa };
  const { error } = await supabase.from("campaigns").update({ cover_path: null }).eq("id", id);
  if (error) {
    log("remover-capa", error);
    return { message: mensagemDoBanco(error, "Não foi possível remover a capa."), tentativa };
  }
  await supabase.storage.from(BUCKET_CAPAS).remove([atual.cover_path]);
  refresh();
  return { ok: true, message: "Capa removida.", tentativa };
}

export async function removerVideo(_prev: AcaoState, fd: FormData): Promise<AcaoState> {
  const tentativa = Date.now();
  await requireAdmin();
  if (isDemoMode) return { ok: true, message: DEMO, tentativa };
  const id = String(fd.get("id") ?? "");
  if (!UUID_RE.test(id)) return { message: "Vídeo não encontrado.", tentativa };

  const supabase = await createClient();
  const { data, error } = await supabase.from("campaign_videos").delete().eq("id", id).select("storage_path");
  if (error || !data?.length) {
    log("remover-video", error);
    return { message: "Não foi possível remover o vídeo.", tentativa };
  }
  await supabase.storage.from(BUCKET_VIDEOS).remove([data[0].storage_path as string]);
  refresh();
  return { ok: true, message: "Vídeo removido.", tentativa };
}
