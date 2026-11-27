/**
 * Validação dos links de publicação (TikTok, Instagram, YouTube).
 * Roda no SERVIDOR antes de gravar; o banco confere de novo (link da rede
 * certa + chave canônica do vídeo contra duplicidade).
 * Não acessa as redes sociais: só confere o FORMATO do link.
 */

export type RedeSocial = "tiktok" | "instagram" | "youtube";

const EXEMPLO: Record<RedeSocial, string> = {
  tiktok: "https://www.tiktok.com/@seuperfil/video/7300000000000000000",
  instagram: "https://www.instagram.com/reel/C1a2b3c4d5e/",
  youtube: "https://www.youtube.com/shorts/dQw4w9WgXcQ",
};

const NOME: Record<RedeSocial, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube" };

const ID_YOUTUBE = /^[A-Za-z0-9_-]{6,20}$/;

export type ResultadoLink = { ok: true; url: string } | { ok: false; erro: string };

/**
 * Confere e LIMPA o link: tira parâmetros de rastreio (?igsh=, ?lang=…),
 * força https e deixa só o endereço do vídeo.
 */
export function validarLinkPublicacao(rede: RedeSocial, entrada: string): ResultadoLink {
  const bruto = entrada.trim();
  const invalido: ResultadoLink = {
    ok: false,
    erro: `Esse link não parece ser de um vídeo do ${NOME[rede]}. Exemplo: ${EXEMPLO[rede]}`,
  };
  if (!bruto) return { ok: false, erro: "Cole o link da publicação." };
  if (bruto.length > 500) return { ok: false, erro: "Link longo demais." };
  if (/\s/.test(bruto)) return { ok: false, erro: "O link não pode ter espaços." };

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(bruto) ? bruto : `https://${bruto}`);
  } catch {
    return invalido;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return invalido;
  if (url.username || url.password || url.port) return invalido;

  const host = url.hostname.toLowerCase();
  const caminho = url.pathname.replace(/\/+$/, "");

  if (rede === "tiktok") {
    if (/^(vm|vt)\.tiktok\.com$/.test(host) && /^\/[A-Za-z0-9]+$/.test(caminho)) {
      return { ok: true, url: `https://${host}${caminho}/` };
    }
    if (/^(www\.|m\.)?tiktok\.com$/.test(host) && /^\/@[^/]+\/(video|photo)\/\d+$/.test(caminho)) {
      return { ok: true, url: `https://${host}${caminho}` };
    }
    return outraRede(host) ?? invalido;
  }

  if (rede === "instagram") {
    if (/^(www\.)?instagram\.com$/.test(host) && /^\/([A-Za-z0-9_.]+\/)?(p|reels?|tv)\/[A-Za-z0-9_-]+$/.test(caminho)) {
      return { ok: true, url: `https://${host}${caminho}/` };
    }
    return outraRede(host) ?? invalido;
  }

  // YouTube
  if (host === "youtu.be") {
    const id = caminho.slice(1);
    return ID_YOUTUBE.test(id) ? { ok: true, url: `https://youtu.be/${id}` } : invalido;
  }
  if (/^((www|m)\.)?youtube\.com$/.test(host)) {
    const curto = /^\/(shorts|live)\/([A-Za-z0-9_-]{6,20})$/.exec(caminho);
    if (curto) return { ok: true, url: `https://www.youtube.com/${curto[1]}/${curto[2]}` };
    const v = url.searchParams.get("v");
    if (caminho === "/watch" && v && ID_YOUTUBE.test(v)) return { ok: true, url: `https://www.youtube.com/watch?v=${v}` };
  }
  return outraRede(host) ?? invalido;
}

/** Link de uma rede diferente da escolhida → mensagem mais clara. */
function outraRede(host: string): ResultadoLink | null {
  const de: RedeSocial | null = /(^|\.)tiktok\.com$/.test(host)
    ? "tiktok"
    : /(^|\.)instagram\.com$/.test(host)
      ? "instagram"
      : /(^|\.)youtube\.com$|^youtu\.be$/.test(host)
        ? "youtube"
        : null;
  return de ? { ok: false, erro: `Esse link é do ${NOME[de]}. Escolha a rede certa ou cole outro link.` } : null;
}
