import { test } from "node:test";
import assert from "node:assert/strict";
import { validarLinkPublicacao } from "./links.ts";

const ok = (rede: "tiktok" | "instagram" | "youtube", entrada: string) => {
  const r = validarLinkPublicacao(rede, entrada);
  assert.ok(r.ok, `deveria aceitar ${entrada}: ${!r.ok ? r.erro : ""}`);
  return r.ok ? r.url : "";
};
const erro = (rede: "tiktok" | "instagram" | "youtube", entrada: string) => {
  const r = validarLinkPublicacao(rede, entrada);
  assert.ok(!r.ok, `deveria recusar ${entrada}`);
  return r.ok ? "" : r.erro;
};

test("TikTok: aceita vídeo e link curto, limpa parâmetros", () => {
  assert.equal(ok("tiktok", "https://www.tiktok.com/@corte.br/video/7301234567890123456?is_from_webapp=1&lang=pt"),
    "https://www.tiktok.com/@corte.br/video/7301234567890123456");
  assert.equal(ok("tiktok", "tiktok.com/@corte/video/123/"), "https://tiktok.com/@corte/video/123");
  assert.equal(ok("tiktok", "https://vm.tiktok.com/ZMabc123/"), "https://vm.tiktok.com/ZMabc123/");
  erro("tiktok", "https://www.tiktok.com/@corte"); // perfil, não vídeo
  erro("tiktok", "https://tiktok.com.golpe.com/@x/video/1");
});

test("Instagram: aceita post, reel e tv", () => {
  assert.equal(ok("instagram", "https://www.instagram.com/reel/C1a2b3c4d5e/?igsh=MWQ1"), "https://www.instagram.com/reel/C1a2b3c4d5e/");
  assert.equal(ok("instagram", "https://instagram.com/p/Cx9_ab-1"), "https://instagram.com/p/Cx9_ab-1/");
  assert.equal(ok("instagram", "https://www.instagram.com/labia/reel/C1a2b3/"), "https://www.instagram.com/labia/reel/C1a2b3/");
  erro("instagram", "https://www.instagram.com/labiadecachorro/"); // perfil
});

test("YouTube: shorts, watch e youtu.be", () => {
  assert.equal(ok("youtube", "https://youtube.com/shorts/dQw4w9WgXcQ?feature=share"), "https://www.youtube.com/shorts/dQw4w9WgXcQ");
  assert.equal(ok("youtube", "https://m.youtube.com/watch?app=desktop&v=dQw4w9WgXcQ&t=10"), "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(ok("youtube", "https://youtu.be/dQw4w9WgXcQ?si=abc"), "https://youtu.be/dQw4w9WgXcQ");
  erro("youtube", "https://www.youtube.com/@labia");
});

test("Recusa link vazio, com espaço, de outra rede ou que não é link", () => {
  assert.equal(erro("tiktok", "   "), "Cole o link da publicação.");
  assert.equal(erro("tiktok", "https://www.tiktok.com/@a b/video/1"), "O link não pode ter espaços.");
  assert.match(erro("instagram", "https://www.tiktok.com/@x/video/1"), /é do TikTok/);
  assert.match(erro("youtube", "https://www.instagram.com/reel/abc/"), /é do Instagram/);
  erro("tiktok", "javascript:alert(1)");
  erro("tiktok", "ftp://tiktok.com/@x/video/1");
  erro("tiktok", "https://user:senha@tiktok.com/@x/video/1");
  erro("tiktok", "isto não é um link");
});

test("http vira https", () => {
  assert.equal(ok("tiktok", "http://www.tiktok.com/@x/video/99"), "https://www.tiktok.com/@x/video/99");
});
