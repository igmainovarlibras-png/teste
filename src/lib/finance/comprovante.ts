import { detectarImagem } from "@/lib/views/comprovante";

/**
 * Comprovante do PAGAMENTO de um saque (anexado pelo admin) — roda no SERVIDOR.
 * Confere o conteúdo real do arquivo (não só a extensão). O Storage confere de novo.
 */
export const BUCKET_COMPROVANTES_SAQUE = "withdrawal-proofs";
export const MAX_BYTES_COMPROVANTE_SAQUE = 5 * 1024 * 1024; // 5 MB

const TIPOS = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
type TipoComprovanteSaque = (typeof TIPOS)[number];
const EXTENSAO: Record<TipoComprovanteSaque, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

function detectar(b: Uint8Array): TipoComprovanteSaque | null {
  // %PDF-
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) {
    return "application/pdf";
  }
  return detectarImagem(b);
}

export function validarComprovanteSaque(arquivo: {
  tamanho: number;
  tipoDeclarado: string;
  inicio: Uint8Array;
}): { ok: true; tipo: TipoComprovanteSaque; extensao: string } | { ok: false; erro: string } {
  if (arquivo.tamanho <= 0) return { ok: false, erro: "O arquivo do comprovante está vazio." };
  if (arquivo.tamanho > MAX_BYTES_COMPROVANTE_SAQUE) return { ok: false, erro: "O comprovante pode ter no máximo 5 MB." };
  if (!(TIPOS as readonly string[]).includes(arquivo.tipoDeclarado)) {
    return { ok: false, erro: "Envie o comprovante em PDF, JPG, PNG ou WEBP." };
  }
  const real = detectar(arquivo.inicio);
  if (!real || real !== arquivo.tipoDeclarado) {
    return { ok: false, erro: "Esse arquivo não é um PDF ou imagem de verdade." };
  }
  return { ok: true, tipo: real, extensao: EXTENSAO[real] };
}
