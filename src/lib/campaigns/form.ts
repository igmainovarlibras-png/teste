/**
 * Formulário de campanha: leitura, validação e travas de edição.
 * A validação que vale é a do SERVIDOR (ação de salvar) — e o banco ainda
 * confere tudo de novo. Sem dependências do Next, para rodar em `npm test`.
 */
import { dataValida, fimDoDia, inicioDoDia, paraDataLocal } from "../dates.ts";

export const REDES = ["tiktok", "instagram", "youtube"] as const;
export type RedeCampanha = (typeof REDES)[number];

export type CampoCampanha =
  | "nome"
  | "descricao"
  | "regras"
  | "requisitos"
  | "redes"
  | "valor"
  | "viewsPorLote"
  | "metaMinima"
  | "orcamento"
  | "limite"
  | "inicio"
  | "fim";

/** O que o formulário envia: texto puro, do jeito que foi digitado. */
export type ValoresCampanha = Record<Exclude<CampoCampanha, "redes">, string> & { redes: string[] };

/** Campanha validada, já no formato do banco (dinheiro em centavos, datas com fuso). */
export type CampanhaValidada = {
  name: string;
  description: string | null;
  rules: string | null;
  requirements: string | null;
  networks: RedeCampanha[];
  rate_cents: number;
  views_per_unit: number;
  min_views: number;
  budget_total_cents: number;
  per_editor_limit_cents: number | null;
  starts_at: string;
  ends_at: string;
};

export type ErrosCampanha = Partial<Record<CampoCampanha, string>>;

export const LIMITE_TEXTO = { descricao: 2000, regras: 4000, requisitos: 4000 } as const;
const MAX_CENTAVOS = 100_000_000_000; // R$ 1 bilhão
const MAX_VIEWS = 1_000_000_000_000;

export const VALORES_VAZIOS: ValoresCampanha = {
  nome: "",
  descricao: "",
  regras: "",
  requisitos: "",
  redes: [],
  valor: "",
  viewsPorLote: "10.000",
  metaMinima: "0",
  orcamento: "",
  limite: "",
  inicio: "",
  fim: "",
};

/* ------------------------------------------------------------------ */
/* Números                                                            */
/* ------------------------------------------------------------------ */

/**
 * "10" · "10,5" · "R$ 1.000,00" · "10.50" → centavos (inteiro).
 * Sem conta com número quebrado: os centavos são lidos como texto.
 */
export function parseCentavos(entrada: string): number | null {
  let s = entrada.replace(/\s|R\$/gi, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ""); // "1.000" = mil
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const centavos = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(centavos) ? centavos : null;
}

/** "10.000" · "10000" → 10000 */
export function parseInteiro(entrada: string): number | null {
  const s = entrada.replace(/[\s.]/g, "");
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

/** 100000 → "1.000,00" (para preencher o campo na edição) */
export function centavosParaTexto(centavos: number): string {
  const reais = Math.floor(centavos / 100).toLocaleString("pt-BR");
  return `${reais},${String(centavos % 100).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------ */
/* Leitura e validação                                                */
/* ------------------------------------------------------------------ */

export function lerValores(fd: FormData): ValoresCampanha {
  const texto = (campo: string) => {
    const v = fd.get(campo);
    return typeof v === "string" ? v : "";
  };
  return {
    nome: texto("nome"),
    descricao: texto("descricao"),
    regras: texto("regras"),
    requisitos: texto("requisitos"),
    redes: fd.getAll("redes").filter((v): v is string => typeof v === "string"),
    valor: texto("valor"),
    viewsPorLote: texto("viewsPorLote"),
    metaMinima: texto("metaMinima"),
    orcamento: texto("orcamento"),
    limite: texto("limite"),
    inicio: texto("inicio"),
    fim: texto("fim"),
  };
}

export function validarCampanha(
  v: ValoresCampanha,
): { ok: true; dados: CampanhaValidada } | { ok: false; erros: ErrosCampanha } {
  const erros: ErrosCampanha = {};

  const nome = v.nome.trim().replace(/\s+/g, " ");
  if (nome.length < 3) erros.nome = "Dê um nome com pelo menos 3 letras.";
  else if (nome.length > 120) erros.nome = "Use no máximo 120 caracteres.";

  const textoLivre = (campo: "descricao" | "regras" | "requisitos") => {
    const t = v[campo].trim();
    if (t.length > LIMITE_TEXTO[campo]) erros[campo] = `Use no máximo ${LIMITE_TEXTO[campo]} caracteres.`;
    return t === "" ? null : t;
  };
  const descricao = textoLivre("descricao");
  const regras = textoLivre("regras");
  const requisitos = textoLivre("requisitos");

  const redes = REDES.filter((r) => v.redes.includes(r));
  if (redes.length === 0) erros.redes = "Escolha pelo menos uma rede social.";

  const valor = parseCentavos(v.valor);
  if (valor === null || valor <= 0) erros.valor = "Informe o valor em reais (ex.: 10,00).";
  else if (valor > MAX_CENTAVOS) erros.valor = "Valor alto demais.";

  const viewsPorLote = parseInteiro(v.viewsPorLote);
  if (viewsPorLote === null || viewsPorLote < 1) erros.viewsPorLote = "Informe quantas views valem esse valor (ex.: 10.000).";
  else if (viewsPorLote > MAX_VIEWS) erros.viewsPorLote = "Número alto demais.";

  const metaMinima = v.metaMinima.trim() === "" ? 0 : parseInteiro(v.metaMinima);
  if (metaMinima === null) erros.metaMinima = "Use só números (ex.: 5.000). Deixe 0 para não exigir meta.";
  else if (metaMinima > MAX_VIEWS) erros.metaMinima = "Número alto demais.";

  const orcamento = parseCentavos(v.orcamento);
  if (orcamento === null || orcamento <= 0) erros.orcamento = "Informe o orçamento máximo em reais (ex.: 5.000,00).";
  else if (orcamento > MAX_CENTAVOS) erros.orcamento = "Valor alto demais.";
  else if (valor !== null && valor > orcamento) erros.valor = "O valor por pagamento não pode ser maior que o orçamento.";

  let limite: number | null = null;
  if (v.limite.trim() !== "") {
    limite = parseCentavos(v.limite);
    if (limite === null || limite <= 0) erros.limite = "Informe um valor em reais ou deixe em branco para não ter limite.";
    else if (orcamento !== null && limite > orcamento) erros.limite = "O limite por editor não pode passar do orçamento.";
  }

  if (!dataValida(v.inicio)) erros.inicio = "Escolha a data de início.";
  if (!dataValida(v.fim)) erros.fim = "Escolha a data de encerramento.";
  else if (dataValida(v.inicio) && v.fim < v.inicio) erros.fim = "O encerramento precisa ser no mesmo dia do início ou depois.";

  if (Object.keys(erros).length > 0) return { ok: false, erros };

  return {
    ok: true,
    dados: {
      name: nome,
      description: descricao,
      rules: regras,
      requirements: requisitos,
      networks: redes,
      rate_cents: valor!,
      views_per_unit: viewsPorLote!,
      min_views: metaMinima!,
      budget_total_cents: orcamento!,
      per_editor_limit_cents: limite,
      starts_at: inicioDoDia(v.inicio),
      ends_at: fimDoDia(v.fim),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Travas de edição (as mesmas que o banco aplica)                    */
/* ------------------------------------------------------------------ */

/** Campos que nunca mudam depois que alguém entra na campanha. */
export const CAMPOS_TRAVADOS_COM_PARTICIPANTES = [
  "networks",
  "rate_cents",
  "views_per_unit",
  "min_views",
  "per_editor_limit_cents",
  "starts_at",
] as const satisfies readonly (keyof CampanhaValidada)[];

/** Numa campanha encerrada, só estes campos ainda podem mudar. */
const CAMPOS_LIVRES_SE_ENCERRADA = ["name", "description", "rules", "requirements"] as const;

export type Trava = "nenhuma" | "participantes" | "encerrada";

export function travaDaCampanha(status: string, participantes: number): Trava {
  if (status === "encerrada") return "encerrada";
  if (participantes > 0) return "participantes";
  return "nenhuma";
}

/** Tira da atualização os campos que a trava não deixa mudar. */
export function camposEditaveis(dados: CampanhaValidada, trava: Trava): Partial<CampanhaValidada> {
  if (trava === "encerrada") {
    return Object.fromEntries(CAMPOS_LIVRES_SE_ENCERRADA.map((c) => [c, dados[c]])) as Partial<CampanhaValidada>;
  }
  if (trava === "participantes") {
    const copia: Partial<CampanhaValidada> = { ...dados };
    for (const c of CAMPOS_TRAVADOS_COM_PARTICIPANTES) delete copia[c];
    return copia;
  }
  return dados;
}

/* ------------------------------------------------------------------ */
/* Preencher o formulário na edição                                   */
/* ------------------------------------------------------------------ */

export type CampanhaParaFormulario = {
  nome: string;
  descricao: string | null;
  regras: string | null;
  requisitos: string | null;
  redes: string[];
  valorCentavos: number;
  viewsPorLote: number;
  metaMinimaViews: number;
  orcamentoTotalCentavos: number;
  limiteIndividualCentavos: number | null;
  inicio: string;
  fim: string;
};

export function valoresDaCampanha(c: CampanhaParaFormulario): ValoresCampanha {
  return {
    nome: c.nome,
    descricao: c.descricao ?? "",
    regras: c.regras ?? "",
    requisitos: c.requisitos ?? "",
    redes: c.redes,
    valor: centavosParaTexto(c.valorCentavos),
    viewsPorLote: c.viewsPorLote.toLocaleString("pt-BR"),
    metaMinima: c.metaMinimaViews.toLocaleString("pt-BR"),
    orcamento: centavosParaTexto(c.orcamentoTotalCentavos),
    limite: c.limiteIndividualCentavos === null ? "" : centavosParaTexto(c.limiteIndividualCentavos),
    inicio: paraDataLocal(c.inicio),
    fim: paraDataLocal(c.fim),
  };
}
