/**
 * Validação do COMPROVANTE (print) das views informadas — roda no SERVIDOR.
 * Não confia na extensão nem no tipo que o navegador diz: confere os
 * primeiros bytes do arquivo ("assinatura" de cada formato de imagem).
 * O Storage e o banco conferem tamanho e tipo de novo.
 */

export const BUCKET_COMPROVANTES = "view-proofs";
export const MAX_BYTES_COMPROVANTE = 5 * 1024 * 1024; // 5 MB
export const TIPOS_COMPROVANTE = ["image/jpeg", "image/png", "image/webp"] as const;
export type TipoComprovante = (typeof TIPOS_COMPROVANTE)[number];

const EXTENSAO: Record<TipoComprovante, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Descobre o formato REAL pela assinatura dos primeiros bytes. */
export function detectarImagem(b: Uint8Array): TipoComprovante | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && // RIFF
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 // WEBP
  ) {
    return "image/webp";
  }
  return null;
}

export type ResultadoComprovante =
  | { ok: true; tipo: TipoComprovante; extensao: string }
  | { ok: false; erro: string };

export function validarComprovante(arquivo: { tamanho: number; tipoDeclarado: string; inicio: Uint8Array }): ResultadoComprovante {
  if (arquivo.tamanho <= 0) return { ok: false, erro: "O arquivo do print está vazio." };
  if (arquivo.tamanho > MAX_BYTES_COMPROVANTE) return { ok: false, erro: "O print pode ter no máximo 5 MB." };
  if (!(TIPOS_COMPROVANTE as readonly string[]).includes(arquivo.tipoDeclarado)) {
    return { ok: false, erro: "Envie o print como imagem JPG, PNG ou WEBP." };
  }
  const real = detectarImagem(arquivo.inicio);
  if (!real) return { ok: false, erro: "Esse arquivo não é uma imagem JPG, PNG ou WEBP de verdade." };
  if (real !== arquivo.tipoDeclarado) return { ok: false, erro: "O conteúdo do arquivo não bate com o tipo de imagem informado." };
  return { ok: true, tipo: real, extensao: EXTENSAO[real] };
}
