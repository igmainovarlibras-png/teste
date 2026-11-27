"use client";

import { CircleAlert, CircleCheck, CloudUpload, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { definirCapa, prepararEnvio, registrarVideo } from "@/lib/campaigns/admin-actions";
import { ENVIO, formatBytes, type TipoEnvio } from "@/lib/campaigns/arquivos";
import { cn } from "@/lib/cn";

type Item = {
  id: string;
  nome: string;
  tamanho: number;
  progresso: number;
  estado: "aguardando" | "enviando" | "salvando" | "ok" | "erro";
  erro?: string;
};

/**
 * Envio de arquivos para o Storage PRIVADO.
 * 1. O servidor confere se é admin e gera um link de envio de uso único.
 * 2. O arquivo vai direto do navegador para o Storage (com barra de progresso).
 * 3. O servidor confere que o arquivo chegou e registra na campanha.
 */
export function FileUpload({
  campanhaId,
  tipo,
  label,
  bloqueado,
}: {
  campanhaId: string;
  tipo: TipoEnvio;
  label: string;
  /** Motivo para não permitir envio (ex.: modo demonstração). */
  bloqueado?: string;
}) {
  const regra = ENVIO[tipo];
  const multiplo = tipo === "video";
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [itens, setItens] = useState<Item[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [arrastando, setArrastando] = useState(false);

  const atualizar = (id: string, mudanca: Partial<Item>) =>
    setItens((lista) => lista.map((i) => (i.id === id ? { ...i, ...mudanca } : i)));

  async function enviar(arquivos: File[]) {
    if (arquivos.length === 0 || ocupado || bloqueado) return;
    const selecionados = multiplo ? arquivos : arquivos.slice(0, 1);
    const novos: Item[] = selecionados.map((f, n) => ({
      id: `${Date.now()}-${n}`,
      nome: f.name,
      tamanho: f.size,
      progresso: 0,
      estado: "aguardando",
    }));
    setItens((lista) => [...novos, ...lista.filter((i) => i.estado !== "ok")].slice(0, 20));
    setOcupado(true);

    let algumOk = false;
    for (const [n, file] of selecionados.entries()) {
      const id = novos[n].id;
      // Checagem rápida aqui; a que vale é a do servidor e a do Storage.
      if (!regra.aceita(file.type)) {
        atualizar(id, { estado: "erro", erro: `Formato não aceito. ${regra.descricao}` });
        continue;
      }
      if (file.size > regra.maxBytes) {
        atualizar(id, { estado: "erro", erro: `Arquivo grande demais (${formatBytes(file.size)}). ${regra.descricao}` });
        continue;
      }
      atualizar(id, { estado: "enviando" });
      try {
        const prep = await prepararEnvio({ campanhaId, tipo, nome: file.name, tamanho: file.size, mime: file.type });
        if (!prep.ok) throw new Error(prep.message);
        await enviarComProgresso(prep.url, file, (p) => atualizar(id, { progresso: p }));
        atualizar(id, { estado: "salvando", progresso: 1 });
        const r =
          tipo === "video"
            ? await registrarVideo({ campanhaId, caminho: prep.caminho, nomeOriginal: file.name })
            : await definirCapa({ campanhaId, caminho: prep.caminho });
        if (!r.ok) throw new Error(r.message ?? "Não foi possível salvar.");
        atualizar(id, { estado: "ok" });
        algumOk = true;
      } catch (e) {
        atualizar(id, { estado: "erro", erro: e instanceof Error ? e.message : "Falha no envio." });
      }
    }
    setOcupado(false);
    if (input.current) input.current.value = "";
    if (algumOk) router.refresh();
  }

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          if (bloqueado) return;
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          void enviar(Array.from(e.dataTransfer.files));
        }}
        className={cn(
          "flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-6 text-center transition-colors",
          arrastando ? "border-gold-500 bg-gold-900/40" : "border-ink-600 bg-ink-900",
        )}
      >
        <CloudUpload aria-hidden className="h-6 w-6 text-gold-400" />
        <div>
          <Button
            variant="secondary"
            size="sm"
            disabled={ocupado || Boolean(bloqueado)}
            onClick={() => input.current?.click()}
          >
            {ocupado && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />}
            {ocupado ? "Enviando…" : label}
          </Button>
          <p className="mt-2 text-xs text-ink-400">
            {bloqueado ?? `${regra.descricao} Você também pode arrastar ${multiplo ? "os arquivos" : "a imagem"} para cá.`}
          </p>
        </div>
        <input
          ref={input}
          type="file"
          accept={regra.accept}
          multiple={multiplo}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => void enviar(Array.from(e.target.files ?? []))}
        />
      </div>

      {itens.length > 0 && (
        <ul className="space-y-2" aria-live="polite">
          {itens.map((i) => (
            <li key={i.id} className="rounded-xl border border-ink-700 bg-ink-900 px-3.5 py-3">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  {i.estado === "ok" ? (
                    <CircleCheck aria-hidden className="h-4 w-4 shrink-0 text-ok-400" />
                  ) : i.estado === "erro" ? (
                    <CircleAlert aria-hidden className="h-4 w-4 shrink-0 text-danger-400" />
                  ) : (
                    <LoaderCircle aria-hidden className="h-4 w-4 shrink-0 animate-spin text-gold-400" />
                  )}
                  <span className="truncate">{i.nome}</span>
                </span>
                <span className="shrink-0 text-xs text-ink-400 tabular">
                  {i.estado === "enviando"
                    ? `${Math.round(i.progresso * 100)}%`
                    : i.estado === "salvando"
                      ? "Salvando…"
                      : i.estado === "ok"
                        ? "Enviado"
                        : i.estado === "aguardando"
                          ? "Na fila"
                          : formatBytes(i.tamanho)}
                </span>
              </div>
              {(i.estado === "enviando" || i.estado === "salvando") && (
                <Progress value={i.progresso} label={`Envio de ${i.nome}`} className="mt-2" />
              )}
              {i.erro && <p className="mt-1.5 text-xs text-danger-400">{i.erro}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Envia o arquivo pelo link de uso único, no mesmo formato da biblioteca do Supabase. */
function enviarComProgresso(url: string, file: File, aoProgredir: (fracao: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const corpo = new FormData();
    corpo.append("cacheControl", "3600");
    corpo.append("", file);

    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("x-upsert", "false");
    // Chave PÚBLICA do projeto (a mesma que já vai no site). Quem autoriza o envio é o link de uso único.
    const chave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (chave) xhr.setRequestHeader("apikey", chave);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) aoProgredir(e.loaded / e.total);
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(erroDoStorage(xhr.status))));
    xhr.onerror = () => reject(new Error("A conexão caiu durante o envio. Tente de novo."));
    xhr.send(corpo);
  });
}

function erroDoStorage(status: number): string {
  if (status === 413) return "O arquivo passou do tamanho máximo permitido.";
  if (status === 415) return "Formato de arquivo não aceito.";
  if (status === 400) return "O armazenamento recusou o arquivo (formato ou tamanho).";
  if (status === 401 || status === 403) return "O link de envio expirou ou não tem permissão. Tente de novo.";
  return `Falha no envio (código ${status}). Tente de novo.`;
}
