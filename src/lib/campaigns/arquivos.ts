/**
 * Arquivos das campanhas (Supabase Storage, buckets PRIVADOS).
 * Caminho sempre: <id-da-campanha>/<id-aleatório>.<extensão>
 * — o nome original nunca vira caminho (evita nomes estranhos e colisões).
 * Usado no navegador (checagem rápida) e no servidor (checagem que vale).
 */

export const BUCKET_VIDEOS = "campaign-materials";
export const BUCKET_CAPAS = "campaign-covers";

const MB = 1024 * 1024;
const TIPOS_CAPA = ["image/jpeg", "image/png", "image/webp"];

export type TipoEnvio = "video" | "capa";

export const ENVIO: Record<
  TipoEnvio,
  { bucket: string; maxBytes: number; accept: string; aceita: (mime: string) => boolean; descricao: string }
> = {
  // Plano gratuito do Supabase: até 50 MB por arquivo (no plano Pro dá para subir esse limite).
  video: {
    bucket: BUCKET_VIDEOS,
    maxBytes: 50 * MB,
    accept: "video/*",
    aceita: (mime) => mime.startsWith("video/"),
    descricao: "Vídeos (MP4, MOV, WEBM…) de até 50 MB cada.",
  },
  capa: {
    bucket: BUCKET_CAPAS,
    maxBytes: 5 * MB,
    accept: TIPOS_CAPA.join(","),
    aceita: (mime) => TIPOS_CAPA.includes(mime),
    descricao: "Imagem JPG, PNG ou WEBP de até 5 MB. Formato horizontal (16:9) fica melhor.",
  },
};

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export const UUID_RE = new RegExp(`^${UUID}$`, "i");

/** O caminho foi gerado pelo nosso servidor para ESTA campanha? */
export function caminhoValido(campanhaId: string, caminho: string): boolean {
  return new RegExp(`^${UUID}/${UUID}\\.[a-z0-9]{1,5}$`).test(caminho) && caminho.startsWith(`${campanhaId}/`);
}

/** "Episódio 1.MP4" → "mp4" */
export function extensaoSegura(nome: string): string | null {
  const m = /\.([a-z0-9]{1,5})$/i.exec(nome.trim());
  return m ? m[1].toLowerCase() : null;
}

/** "episodio_01-bruto.mp4" → "episodio 01-bruto" (título inicial do vídeo) */
export function tituloDoArquivo(nome: string): string {
  const semExtensao = nome.trim().replace(/\.[a-z0-9]{1,5}$/i, "");
  const limpo = semExtensao.replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  return (limpo || "Vídeo original").slice(0, 160);
}

const umaCasa = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${umaCasa.format(bytes / 1024)} KB`;
  if (bytes < 1024 * MB) return `${umaCasa.format(bytes / MB)} MB`;
  return `${umaCasa.format(bytes / (1024 * MB))} GB`;
}
