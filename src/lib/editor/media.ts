// GalaxyCut — registro de mídia (blobs, URLs, miniaturas, picos de áudio)
"use client";

import { MediaMeta, uid } from "./types";
import { idbDel, idbGet, idbPut, MAX_PERSIST_BYTES } from "./mediaDB";
import { decodeAudioOf, peaksFromBuffer } from "./wav";
import { t } from "./i18n";
import { toast } from "sonner";
// v9.2: re-download de mídia de stock na reidratação de links compartilhados
import { resolveIaFile, downloadStockFile } from "./stockClient";

// arquivo grande demais pra cota do IndexedDB: avisa 1x a cada 10s — sem isso,
// importar uma pasta de vídeos pesados dispara um toast por arquivo
let lastBigWarn = 0;
function warnBigFile(bytes: number) {
  const now = Date.now();
  if (now - lastBigWarn < 10_000) return;
  lastBigWarn = now;
  toast.warning(t("mp.tooBig"), {
    description: t("mp.tooBigDesc", { size: (bytes / 1048576).toFixed(0) }),
  });
}

// C-03: a gravação no IndexedDB pode falhar DEPOIS (cota) — avisa com a
// mesma parcimônia, pra edição não parecer salva quando o arquivo não ficou.
let lastPersistWarn = 0;
function warnPersistFailed() {
  const now = Date.now();
  if (now - lastPersistWarn < 10_000) return;
  lastPersistWarn = now;
  toast.warning(t("mp.persistFail"), { description: t("mp.persistFailDesc") });
}

/** A-11: GIF animado — conta quadros e soma os atrasos (GCE) pra duração
 *  real, em vez de fingir imagem estática de 4,8s. Varredura tolerante
 *  dos blocos, sem decodificar pixels. */
export function gifInfo(bytes: Uint8Array): { frames: number; duration: number } {
  if (bytes.length < 13 || bytes[0] !== 0x47 || bytes[1] !== 0x49 || bytes[2] !== 0x46) {
    return { frames: 0, duration: 0 };
  }
  let frames = 0;
  let delayCs = 0;
  for (let i = 13; i < bytes.length; i++) {
    if (bytes[i] === 0x21 && i + 7 < bytes.length && bytes[i + 1] === 0xf9 && bytes[i + 2] === 4) {
      delayCs += bytes[i + 4] | (bytes[i + 5] << 8);
      i += 7; // bloco GCE inteiro; o ++ do for cai no próximo bloco
      continue;
    }
    if (bytes[i] === 0x2c) frames++;
    else if (bytes[i] === 0x3b) break;
  }
  return { frames, duration: delayCs / 100 };
}

class MediaRegistry {
  private blobs = new Map<string, Blob>();
  private urls = new Map<string, string>();
  private cachedMetas = new Map<string, MediaMeta>();
  /** C-04: arquivos de mídias removidas que o Ctrl+Z ainda pode restaurar.
   *  Ficam retidos (memória + IndexedDB) até nenhum snapshot do histórico
   *  referenciá-los — aí o store manda liberar de verdade (drop). */
  private retained = new Set<string>();

  hasBlob(id: string) {
    return this.blobs.has(id);
  }

  getUrl(id: string): string | undefined {
    return this.urls.get(id);
  }

  getBlob(id: string): Blob | undefined {
    return this.blobs.get(id);
  }

  async ensureBlob(id: string): Promise<Blob | undefined> {
    const existing = this.blobs.get(id);
    if (existing) return existing;
    try {
      const blob = await idbGet(id);
      if (blob) {
        this.put(id, blob, { persist: false });
        return blob;
      }
    } catch {}
    return undefined;
  }

  async ensureUrl(id: string): Promise<string | undefined> {
    const existing = this.urls.get(id);
    if (existing) return existing;
    const blob = await this.ensureBlob(id);
    if (blob) return this.urls.get(id);
    return undefined;
  }

  put(id: string, blob: Blob, opts?: { persist?: boolean }) {
    if (this.blobs.get(id) !== blob && this.urls.has(id)) {
      URL.revokeObjectURL(this.urls.get(id)!);
      this.urls.delete(id);
    }
    this.blobs.set(id, blob);
    this.retained.delete(id); // arquivo presente de novo = não é mais "removido"
    if (!this.urls.has(id)) this.urls.set(id, URL.createObjectURL(blob));
    if (opts?.persist !== false) {
      if (blob.size > MAX_PERSIST_BYTES) warnBigFile(blob.size);
      else void idbPut(id, blob).then((ok) => { if (!ok) warnPersistFailed(); });
    }
  }

  /** C-04: marca o arquivo como retido pro undo (não apaga nada ainda). */
  retain(id: string) {
    if (this.blobs.has(id)) this.retained.add(id);
  }

  isRetained(id: string) {
    return this.retained.has(id);
  }

  retainedIds(): string[] {
    return [...this.retained];
  }

  /** volta a ser mídia normal (undo restaurou / outra edição usa o arquivo) */
  unretain(id: string) {
    this.retained.delete(id);
  }

  drop(id: string) {
    const u = this.urls.get(id);
    if (u) URL.revokeObjectURL(u);
    this.urls.delete(id);
    this.blobs.delete(id);
    this.cachedMetas.delete(id);
    this.retained.delete(id);
    idbDel(id);
  }

  duplicate(id: string, newId = uid()): Blob | undefined {
    const b = this.blobs.get(id);
    if (!b) return undefined;
    this.put(newId, b);
    return b;
  }

  guessKind(file: File | Blob, name: string): "video" | "image" | "audio" {
    const rawType = (file instanceof File || (file && "type" in file)) ? ((file.type as string) || "").toLowerCase().trim() : "";
    if (rawType) {
      if (rawType.startsWith("image/")) return "image";
      if (rawType.startsWith("audio/")) return "audio";
      if (rawType.startsWith("video/")) return "video";
    }

    const n = (name || "").toLowerCase().trim();
    // Lista completa de formatos de IMAGEM
    if (/\.(png|jpe?g|jfif|jif|jpe|jfi|webp|gif|avif|bmp|dib|svg|svgz|ico|tiff?|tif|heic|heif|raw|cr2|nef|arw|dng|psd|ai|eps|hdr)$/i.test(n)) {
      return "image";
    }
    // Lista completa de formatos de ÁUDIO
    if (/\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|wma|aiff?|aifc|alac|caf|mka|ac3|dts|amr|midi?|weba)$/i.test(n)) {
      return "audio";
    }
    // Lista completa de formatos de VÍDEO
    if (/\.(mp4|m4v|webm|mov|mkv|avi|wmv|flv|f4v|ts|mts|m2ts|vob|ogv|3gp|3g2|mpe?g|mpe|mpv|m2v|mxf|rmvb?|rm|asf|divx|xvid|y4m|nut|h26[45]|hevc|264)$/i.test(n)) {
      return "video";
    }

    // Se a extensão for ambígua ou ausente, presume imagem para probe inicial rápido
    return "image";
  }

  /** Importa um arquivo com segurança total e detecção inteligente em cascata */
  async importFile(file: File | Blob, forcedName?: string): Promise<MediaMeta> {
    const name = forcedName || (file instanceof File ? file.name : "mídia");
    let kind = this.guessKind(file, name);
    const id = uid();
    this.put(id, file);
    let meta: MediaMeta | null = null;

    if (kind === "image") {
      try {
        meta = await this.probeImage(id, name, file);
      } catch {
        // Falhou como imagem: tenta vídeo, depois áudio
        try {
          meta = await this.probeVideo(id, name, this.urls.get(id)!);
          kind = "video";
        } catch {
          try {
            meta = await this.probeAudio(id, name, this.urls.get(id)!, file);
            kind = "audio";
          } catch {
            meta = null;
          }
        }
      }
    } else if (kind === "video") {
      try {
        meta = await this.probeVideo(id, name, this.urls.get(id)!);
      } catch {
        // Se falhou como vídeo (ex: fotos dentro de pastas sem MIME ou formatos não suportados pelo browser), tenta imagem!
        try {
          meta = await this.probeImage(id, name, file);
          kind = "image";
        } catch {
          try {
            meta = await this.probeAudio(id, name, this.urls.get(id)!, file);
            kind = "audio";
          } catch {
            meta = null;
          }
        }
      }
    } else {
      try {
        meta = await this.probeAudio(id, name, this.urls.get(id)!, file);
      } catch {
        try {
          meta = await this.probeImage(id, name, file);
          kind = "image";
        } catch {
          try {
            meta = await this.probeVideo(id, name, this.urls.get(id)!);
            kind = "video";
          } catch {
            meta = null;
          }
        }
      }
    }

    if (!meta) {
      // A-11: arquivo que nenhum probe abriu entra MARCADO como
      // indecodificável — a UI avisa "não abre neste navegador" em vez de
      // fingir mídia boa com duração/dimensão inventadas que não toca
      const cleanName = name.toLowerCase().trim();
      const isImg = /\.(png|jpe?g|jfif|webp|gif|avif|bmp|svg|tiff?|heic)$/i.test(cleanName);
      const isAud = /\.(mp3|wav|ogg|m4a|aac|flac|opus|wma|aiff?)$/i.test(cleanName);
      if (isImg || kind === "image") {
        meta = { id, name, kind: "image", duration: 4.8, width: 0, height: 0, thumbnail: "", source: "local", decodeError: true };
      } else if (isAud || kind === "audio") {
        meta = { id, name, kind: "audio", duration: 0, width: 0, height: 0, source: "local", decodeError: true };
      } else {
        meta = { id, name, kind: "video", duration: 0, width: 0, height: 0, thumbnail: "", source: "local", decodeError: true };
      }
    }

    this.cachedMetas.set(id, meta);
    return meta;
  }

  /** Revincula mídia ausente após recarregar a página */
  async relink(id: string, file: File | Blob): Promise<MediaMeta | null> {
    this.put(id, file);
    // A-11: quem manda é o arquivo NOVO (nome e tipo dele), não o nome
    // antigo guardado — relink com outro formato reclassifica certo
    const name = file instanceof File ? file.name : (this.cachedMetas.get(id)?.name ?? "mídia");
    const kind = this.guessKind(file, name);
    let meta: MediaMeta;
    try {
      if (kind === "image") meta = await this.probeImage(id, name, file);
      else if (kind === "video") meta = await this.probeVideo(id, name, this.urls.get(id)!);
      else meta = await this.probeAudio(id, name, this.urls.get(id)!, file);
    } catch {
      meta = { id, name, kind, duration: 0, width: 0, height: 0, source: "local", decodeError: true };
    }
    this.cachedMetas.set(id, meta);
    return meta;
  }

  private async probeImage(id: string, name: string, blob: Blob): Promise<MediaMeta> {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("Falha ao carregar imagem"));
      img.src = url;
    });
    const thumbnail = thumbFromImage(img);
    URL.revokeObjectURL(url);
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("imagem sem dimensão");
    // A-11: GIF animado entra com a duração real do loop e selo animated
    if (/\.gif$/i.test(name) || blob.type === "image/gif") {
      try {
        const info = gifInfo(new Uint8Array(await blob.arrayBuffer()));
        if (info.frames > 1) {
          return {
            id, name, kind: "image",
            duration: info.duration > 0 ? info.duration : 4.8,
            width: img.naturalWidth, height: img.naturalHeight, thumbnail, source: "local",
            animated: true,
          };
        }
      } catch {
        /* cai no caminho estático */
      }
    }
    return { id, name, kind: "image", duration: 4.8, width: img.naturalWidth, height: img.naturalHeight, thumbnail, source: "local" };
  }

  private async probeVideo(id: string, name: string, url: string): Promise<MediaMeta> {
    const v = document.createElement("video");
    v.preload = "auto";
    v.muted = true;
    v.playsInline = true;
    v.crossOrigin = "anonymous";
    v.src = url;

    try {
      v.load();
    } catch {}

    let duration = 0;
    let width = 0;
    let height = 0;
    let thumbnail = "";

    try {
      await waitMediaReady(v, 6000);

      if (isFinite(v.duration) && v.duration > 0) {
        duration = v.duration;
      } else {
        // Correção para MKV e WebM no Chrome onde v.duration é Infinity
        try {
          v.currentTime = 1e7;
          await new Promise<void>((resolve) => {
            const onSeek = () => {
              v.removeEventListener("seeked", onSeek);
              v.removeEventListener("timeupdate", onSeek);
              resolve();
            };
            v.addEventListener("seeked", onSeek, { once: true });
            v.addEventListener("timeupdate", onSeek, { once: true });
            setTimeout(resolve, 500);
          });
          if (isFinite(v.duration) && v.duration > 0) {
            duration = v.duration;
          } else if (isFinite(v.currentTime) && v.currentTime > 0) {
            duration = v.currentTime;
          }
          v.currentTime = 0;
        } catch {}
      }

      // v9.4.2: arquivo de ÁUDIO PURO num container de vídeo (.webm/.mp4 sem
      // trilha de vídeo — nota de voz exportada, gravação etc.) tinha
      // videoWidth === 0 e era classificado como "vídeo": ia pra track de
      // vídeo, virava clipe de "vídeo" sem imagem e complicava a edição.
      // Agora o probe recusa e o importFile reclassifica como ÁUDIO.
      if (v.videoWidth === 0 || v.videoHeight === 0) {
        if (isFinite(v.duration) && v.duration > 0) {
          throw new Error("audio-only");
        }
      }

      if (v.videoWidth > 0 && v.videoHeight > 0) {
        width = v.videoWidth;
        height = v.videoHeight;
      }

      try {
        thumbnail = await new Promise<string>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            try {
              resolve(thumbFromVideo(v));
            } catch {
              resolve("");
            }
          };
          v.addEventListener("seeked", finish, { once: true });
          setTimeout(finish, 1500);
          try {
            v.currentTime = Math.min((duration || 5) / 2, 0.5);
          } catch {
            finish();
          }
        });
      } catch {
        thumbnail = "";
      }
    } catch (e) {
      // v9.4.2: sinal de "arquivo só de áudio em container de vídeo" PROPAGA
      // pro importFile reclassificar como áudio (não é warning — é rota)
      if (e instanceof Error && e.message === "audio-only") throw e;
      console.warn("probeVideo warning:", e);
    }

    // Se duration ainda for <= 0, extrai a duração exata da trilha de áudio
    // (A-11: duração real de exatamente 5,0s NÃO é sobrescrita)
    const blob = this.blobs.get(id);
    if (duration <= 0 && blob) {
      try {
        const audioBuf = await decodeAudioOf(blob, 5);
        if (audioBuf && audioBuf.duration > 0) {
          duration = audioBuf.duration;
        }
      } catch {}
    }

    // A-11: sem duração e sem quadro de vídeo = indecodificável aqui;
    // lança pro importFile tentar outro tipo ou marcar decodeError
    if (duration <= 0 || width <= 0 || height <= 0) throw new Error("vídeo indecodificável");

    let peaks: number[] | undefined;
    try {
      if (blob && blob.size < 400 * 1024 * 1024) peaks = await computePeaks(blob, duration, 900);
    } catch {
      peaks = undefined;
    }
    return { id, name, kind: "video", duration, width, height, thumbnail, peaks, source: "local" };
  }

  private async probeAudio(id: string, name: string, url: string, blob: Blob): Promise<MediaMeta> {
    const a = document.createElement("audio");
    a.preload = "metadata";
    a.src = url;
    let duration = 0;
    try {
      await waitMediaReady(a, 5000);
      if (isFinite(a.duration) && a.duration > 0) {
        duration = a.duration;
      }
    } catch {}

    // Extrai a duração real completa decodificando o buffer de áudio (resolve o bug do áudio pela metade)
    let peaks: number[] | undefined;
    try {
      const audioBuf = await decodeAudioOf(blob, duration || 10);
      if (audioBuf && audioBuf.duration > 0) {
        duration = audioBuf.duration;
      }
      peaks = peaksFromBuffer(audioBuf, 600);
    } catch {
      peaks = undefined;
    }

    if (duration <= 0) throw new Error("áudio indecodificável"); // A-11
    return { id, name, kind: "audio", duration, width: 0, height: 0, peaks, source: "local" };
  }
}

function waitMediaReady(el: HTMLMediaElement, timeoutMs = 6000): Promise<void> {
  return new Promise((res) => {
    if (el.readyState >= 1) return res();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      el.removeEventListener("loadedmetadata", finish);
      el.removeEventListener("loadeddata", finish);
      el.removeEventListener("canplay", finish);
      el.removeEventListener("error", finish);
      clearTimeout(timer);
      res();
    };
    el.addEventListener("loadedmetadata", finish, { once: true });
    el.addEventListener("loadeddata", finish, { once: true });
    el.addEventListener("canplay", finish, { once: true });
    el.addEventListener("error", finish, { once: true });
    const timer = setTimeout(finish, timeoutMs);
  });
}

function thumbCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  const H = 120;
  const W = Math.max(2, Math.round((w / Math.max(1, h)) * H));
  c.width = Math.min(320, Math.max(48, W));
  c.height = H;
  const ctx = c.getContext("2d")!;
  return [c, ctx];
}

function thumbFromVideo(v: HTMLVideoElement): string {
  const [c, ctx] = thumbCanvas(v.videoWidth || 1080, v.videoHeight || 1920);
  ctx.drawImage(v, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.55);
}

function thumbFromImage(img: HTMLImageElement): string {
  const [c, ctx] = thumbCanvas(img.naturalWidth || 1080, img.naturalHeight || 1080);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.55);
}

async function computePeaks(blob: Blob, duration: number, sampleCount = 600): Promise<number[]> {
  try {
    const audioBuf = await decodeAudioOf(blob, duration);
    return peaksFromBuffer(audioBuf, sampleCount);
  } catch {
    return [];
  }
}

/**
 * Recupera do IndexedDB os arquivos das mídias cujo blob NÃO está no registro
 * (depois do F5 o registro nasce vazio — independe da flag missing do localStorage,
 * que só retrata o momento em que o projeto foi salvo).
 */
export async function rehydrateMedia(metas: MediaMeta[]): Promise<MediaMeta[]> {
  const need = metas.filter((m) => !registry.hasBlob(m.id));
  if (!need.length) return metas;
  const fixed = new Set<string>();
  for (const m of need) {
    try {
      const blob = await idbGet(m.id);
      if (blob) {
        registry.put(m.id, blob, { persist: false });
        fixed.add(m.id);
      }
    } catch {
      /* sem chance — continua ausente */
    }
  }
  if (!fixed.size) return metas;
  return metas.map((m) => (fixed.has(m.id) ? { ...m, missing: false } : m));
}

/**
 * v9.2 — reidratação COM RE-DOWNLOAD da fonte (links compartilhados).
 * Quem abre um #s=… não tem os blobs do autor no IndexedDB — mídia de stock
 * (stockUrl) é baixada de novo aqui pra edição tocar de verdade na máquina
 * de quem abriu (antes: tudo vira placeholder → vídeo preto, áudio sumido).
 * Itens do Internet Archive entram pelo DERIVADO LEVE (resolveIaFile), não
 * pelo original 4K. onProgress informa a carga (pra tela "Preparando…").
 */
export async function rehydrateMediaWithSources(
  metas: MediaMeta[],
  onProgress?: (done: number, total: number) => void,
): Promise<MediaMeta[]> {
  // 1ª passada: o que já existe no navegador (IndexedDB) — rápido e offline
  let out = await rehydrateMedia(metas);
  const stillMissing = out.filter((m) => !registry.hasBlob(m.id) && !m.decodeError);
  if (!stillMissing.length) {
    onProgress?.(1, 1);
    return out;
  }

  // 2ª passada: mídia de stock — baixa da fonte original
  const fixed = new Set<string>();
  const total = stillMissing.length;
  let done = 0;
  for (const m of stillMissing) {
    try {
      const stockUrl = m.stockUrl;
      if (!stockUrl) continue;
      let url = stockUrl;
      // Internet Archive details → resolve o arquivo leve derivado
      const iaMatch = stockUrl.match(/archive\.org\/details\/([^/?#]+)/);
      if (iaMatch) {
        const r = await resolveIaFile(iaMatch[1]);
        url = r.url;
      }
      const blob = await downloadStockFile(url);
      if (blob && blob.size > 0) {
        registry.put(m.id, blob); // persiste: próximo F5 não baixa de novo
        fixed.add(m.id);
      }
    } catch {
      /* a fonte pode ter caído — segue sem essa mídia (placeholder honesto) */
    } finally {
      done++;
      onProgress?.(done, total);
    }
  }

  if (!fixed.size) return out;
  out = out.map((m) => (fixed.has(m.id) ? { ...m, missing: false } : m));
  return out;
}

export const registry = new MediaRegistry();
