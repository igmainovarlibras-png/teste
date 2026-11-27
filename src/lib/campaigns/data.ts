import "server-only";
import { cache } from "react";
import { requireUser } from "@/lib/auth/session";
import { formatDateBR } from "@/lib/dates";
import { CAMPANHAS_DEMO, type Rede } from "@/lib/demo/shared";
import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { BUCKET_CAPAS, BUCKET_VIDEOS, UUID_RE } from "./arquivos";

/** Informações PÚBLICAS de uma campanha (o que todo usuário logado vê). */
export type CampanhaVitrine = {
  id: string;
  nome: string;
  descricao: string | null;
  regras: string | null;
  requisitos: string | null;
  redes: Rede[];
  valorCentavos: number;
  viewsPorLote: number;
  metaMinimaViews: number;
  orcamentoTotalCentavos: number;
  orcamentoComprometidoCentavos: number;
  limiteIndividualCentavos: number | null;
  inicio: string;
  fim: string;
  status: "ativa" | "pausada" | "encerrada";
  /** Link temporário e privado da capa (null = sem capa). */
  capaUrl: string | null;
};

/** Material EXCLUSIVO (vídeo original). `url` é um link temporário e privado. */
export type Material = {
  id: string;
  titulo: string;
  tamanhoBytes: number | null;
  url: string | null;
};

/** Participação do usuário logado numa campanha. */
export type Participacao = {
  entrouEm: string;
  situacao: "ativa" | "removida";
};

/** O usuário pode baixar os vídeos originais desta campanha? */
export type AcessoMateriais =
  | { estado: "liberado"; materiais: Material[] }
  | { estado: "precisa_participar" }
  | { estado: "removido" };

const LINK_VALIDADE_SEGUNDOS = 60 * 60; // links temporários valem 1 hora

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Gera links TEMPORÁRIOS para arquivos de um bucket privado.
 * O Storage só gera para quem pode LER o arquivo (regras RLS do banco).
 */
export async function assinarUrls(
  supabase: Supabase,
  bucket: string,
  caminhos: (string | null)[],
): Promise<Map<string, string>> {
  const unicos = [...new Set(caminhos.filter((c): c is string => Boolean(c)))];
  if (unicos.length === 0) return new Map();
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(unicos, LINK_VALIDADE_SEGUNDOS);
  if (error) console.warn(`[arquivos] não foi possível gerar links · bucket=${bucket}`);
  const links = new Map<string, string>();
  for (const l of data ?? []) {
    if (l.path && l.signedUrl && !l.error) links.set(l.path, l.signedUrl);
  }
  return links;
}

/* ---------------------------------------------------------------- */
/* ⚠️ DADOS DEMONSTRATIVOS                                          */
/* ---------------------------------------------------------------- */
const DETALHES_DEMO: Record<string, { descricao: string; regras: string; requisitos: string; materiais: string[] }> = {
  c1: {
    descricao: "Cortes das melhores respostas da Temporada 3. Foque nos momentos de virada e nas frases de efeito.",
    regras: "Use o áudio original. Mantenha a marca d'água da Lábia de Cachorro. Proibido usar views compradas.",
    requisitos: "Vídeo vertical 9:16, entre 15 e 90 segundos, legenda em português.",
    materiais: ["Episódio 1 — bruto", "Episódio 2 — bruto", "Episódio 3 — bruto"],
  },
  c2: {
    descricao: "Recortes do episódio #48 do podcast. Os trechos mais comentados rendem mais.",
    regras: "Cite o podcast na descrição. Não altere o sentido das falas.",
    requisitos: "Vídeo vertical, até 60 segundos.",
    materiais: ["Podcast #48 — câmera 1", "Podcast #48 — câmera 2"],
  },
  c3: {
    descricao: "Desafio oficial da marca: recrie o bordão com seu estilo de edição.",
    regras: "Use a hashtag oficial. Uma publicação por rede social.",
    requisitos: "Vídeo vertical, entre 10 e 45 segundos.",
    materiais: ["Bordão oficial — áudio", "Bordão oficial — vídeo"],
  },
  c4: {
    descricao: "Bastidores das gravações. Campanha pausada temporariamente.",
    regras: "Aguarde a reabertura.",
    requisitos: "—",
    materiais: ["Bastidores — parte 1"],
  },
  c5: {
    descricao: "Campanha comemorativa encerrada.",
    regras: "—",
    requisitos: "—",
    materiais: ["Especial 1 milhão — bruto"],
  },
};

/** ⚠️ Demo: títulos dos vídeos fictícios de uma campanha. */
export function materiaisDemo(campanhaId: string): string[] {
  return DETALHES_DEMO[campanhaId]?.materiais ?? [];
}

const PARTICIPACOES_DEMO: Record<string, Record<string, Participacao>> = {
  // c3 fica livre para testar o botão "Participar"
  "demo-assinante": {
    c1: { entrouEm: "2026-10-20T14:30:00-03:00", situacao: "ativa" },
    c2: { entrouEm: "2026-10-22T09:10:00-03:00", situacao: "ativa" },
  },
  // editor antigo que já participava (histórico preservado)
  "demo-vencido": { c1: { entrouEm: "2026-10-01T18:00:00-03:00", situacao: "ativa" } },
};

export function campanhaDemo(id: string): CampanhaVitrine | null {
  const c = CAMPANHAS_DEMO.find((x) => x.id === id);
  if (!c) return null;
  const d = DETALHES_DEMO[c.id];
  return {
    ...c,
    descricao: d?.descricao ?? null,
    regras: d?.regras ?? null,
    requisitos: d?.requisitos ?? null,
    capaUrl: null,
  };
}

/* ---------------------------------------------------------------- */
/* Supabase                                                          */
/* ---------------------------------------------------------------- */
export const COLUNAS_CAMPANHA =
  "id, name, description, rules, requirements, networks, rate_cents, views_per_unit, min_views, budget_total_cents, budget_committed_cents, per_editor_limit_cents, starts_at, ends_at, status, cover_path";

export type CampanhaRow = {
  id: string;
  name: string;
  description: string | null;
  rules: string | null;
  requirements: string | null;
  networks: Rede[];
  rate_cents: number;
  views_per_unit: number;
  min_views: number;
  budget_total_cents: number;
  budget_committed_cents: number;
  per_editor_limit_cents: number | null;
  starts_at: string;
  ends_at: string;
  status: "rascunho" | CampanhaVitrine["status"];
  cover_path: string | null;
};

/** Linha do banco → formato das telas (dinheiro continua em centavos). */
export function camposDaLinha(r: CampanhaRow) {
  return {
    id: r.id,
    nome: r.name,
    descricao: r.description,
    regras: r.rules,
    requisitos: r.requirements,
    redes: r.networks,
    valorCentavos: Number(r.rate_cents),
    viewsPorLote: Number(r.views_per_unit),
    metaMinimaViews: Number(r.min_views),
    orcamentoTotalCentavos: Number(r.budget_total_cents),
    orcamentoComprometidoCentavos: Number(r.budget_committed_cents),
    limiteIndividualCentavos: r.per_editor_limit_cents === null ? null : Number(r.per_editor_limit_cents),
    inicio: r.starts_at,
    fim: r.ends_at,
  };
}

function vitrineDaLinha(r: CampanhaRow, capas: Map<string, string>): CampanhaVitrine {
  return {
    ...camposDaLinha(r),
    status: r.status as CampanhaVitrine["status"],
    capaUrl: r.cover_path ? (capas.get(r.cover_path) ?? null) : null,
  };
}

const PUBLICADAS = ["ativa", "pausada", "encerrada"];

/* ---------------------------------------------------------------- */
/* API usada pelas telas                                             */
/* ---------------------------------------------------------------- */

/**
 * Nome de cada campanha pelo id. `submissions` não tem ligação direta com
 * `campaigns` no banco (a chave vai para `campaign_participants`), então o
 * atalho `campaigns(name)` do Supabase não funciona: buscamos à parte.
 */
export async function nomesDasCampanhas(supabase: Supabase, ids: string[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids)].filter((id) => UUID_RE.test(id));
  if (unicos.length === 0) return new Map();
  const { data, error } = await supabase.from("campaigns").select("id, name").in("id", unicos);
  if (error) console.warn(`[campanhas] erro ao ler nomes · code=${error.code ?? "?"}`);
  return new Map((data ?? []).map((r) => [r.id as string, r.name as string]));
}

/** Vitrine: campanhas publicadas (o banco esconde rascunhos via RLS). */
export async function listarCampanhas(): Promise<CampanhaVitrine[]> {
  await requireUser();
  if (isDemoMode) return CAMPANHAS_DEMO.map((c) => campanhaDemo(c.id)!);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("campaigns")
    .select(COLUNAS_CAMPANHA)
    .in("status", PUBLICADAS)
    .order("ends_at", { ascending: true })
    .returns<CampanhaRow[]>();
  if (error || !data) {
    console.warn(`[campanhas] erro ao listar · code=${error?.code ?? "?"}`);
    return [];
  }
  const capas = await assinarUrls(supabase, BUCKET_CAPAS, data.map((r) => r.cover_path));
  const ordem = { ativa: 0, pausada: 1, encerrada: 2 } as const;
  return data.map((r) => vitrineDaLinha(r, capas)).sort((a, b) => ordem[a.status] - ordem[b.status]);
}

export async function buscarCampanha(id: string): Promise<CampanhaVitrine | null> {
  await requireUser();
  if (isDemoMode) return campanhaDemo(id);
  if (!UUID_RE.test(id)) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("campaigns")
    .select(COLUNAS_CAMPANHA)
    .eq("id", id)
    .in("status", PUBLICADAS)
    .maybeSingle<CampanhaRow>();
  if (!data) return null;
  const capas = await assinarUrls(supabase, BUCKET_CAPAS, [data.cover_path]);
  return vitrineDaLinha(data, capas);
}

/** Campanhas em que o usuário logado participa (com data e situação). Lido uma vez por requisição. */
export const minhasParticipacoes = cache(async (): Promise<Map<string, Participacao>> => {
  const user = await requireUser();
  if (user.isDemo) return new Map(Object.entries(PARTICIPACOES_DEMO[user.id] ?? {}));

  const supabase = await createClient();
  const { data } = await supabase
    .from("campaign_participants")
    .select("campaign_id, joined_at, status")
    .eq("user_id", user.id);
  return new Map(
    (data ?? []).map((r) => [
      r.campaign_id as string,
      { entrouEm: r.joined_at as string, situacao: r.status as Participacao["situacao"] },
    ]),
  );
});

/**
 * Vídeos originais da campanha — grátis para quem PARTICIPA (ou admin).
 * Mesmo que esta checagem fosse burlada, o RLS do banco e do Storage
 * devolveriam lista vazia e recusariam gerar os links.
 */
export async function listarMateriais(campanhaId: string): Promise<AcessoMateriais> {
  const user = await requireUser();
  if (user.role !== "admin") {
    const participacao = (await minhasParticipacoes()).get(campanhaId);
    if (!participacao) return { estado: "precisa_participar" };
    if (participacao.situacao !== "ativa") return { estado: "removido" };
  }

  if (isDemoMode) {
    return {
      estado: "liberado",
      materiais: materiaisDemo(campanhaId).map((titulo, i) => ({
        id: `${campanhaId}-${i}`,
        titulo,
        tamanhoBytes: null,
        url: null, // demonstração: não há arquivos de verdade
      })),
    };
  }
  if (!UUID_RE.test(campanhaId)) return { estado: "liberado", materiais: [] };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("campaign_videos")
    .select("id, title, storage_path, size_bytes")
    .eq("campaign_id", campanhaId)
    .order("created_at");
  if (error || !data || data.length === 0) return { estado: "liberado", materiais: [] };

  const links = await assinarUrls(supabase, BUCKET_VIDEOS, data.map((v) => v.storage_path as string));
  return {
    estado: "liberado",
    materiais: data.map((v) => ({
      id: v.id as string,
      titulo: v.title as string,
      tamanhoBytes: v.size_bytes === null ? null : Number(v.size_bytes),
      url: links.get(v.storage_path as string) ?? null,
    })),
  };
}

/** Por que a campanha NÃO aceita novos participantes agora? (null = aceita) */
export function motivoFechada(c: CampanhaVitrine, agora = new Date()): string | null {
  if (c.status === "pausada") return "Campanha pausada no momento.";
  if (c.status === "encerrada") return "Campanha encerrada.";
  if (agora < new Date(c.inicio)) return `Abre para participação em ${formatDateBR(c.inicio)}.`;
  if (agora >= new Date(c.fim)) return "O prazo desta campanha terminou.";
  if (c.orcamentoComprometidoCentavos >= c.orcamentoTotalCentavos) return "O orçamento desta campanha acabou.";
  return null;
}

/** A campanha está aceitando novos participantes agora? (mesmas regras do banco) */
export function aceitaParticipantes(c: CampanhaVitrine, agora = new Date()): boolean {
  return motivoFechada(c, agora) === null;
}
