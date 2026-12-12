// GalaxyCut — remoção de fundo IA (lacuna CapCut P0).
// Modelo: MODNet (Xenova/modnet, Apache-2.0, q8 ~6,6MB) no mesmo runtime
// transformers.js do Whisper — retrato/pessoa, que é o caso das poses.
// Avaliados e descartados: RMBG-1.4 (CC BY-NC, ruim pra canal
// monetizado), BiRefNet (114MB+, pesado pro notebook), MediaPipe selfie
// (WASM de 15MB pra hospedar; modelo só pessoa com borda dura).
// Escopo honesto do MVP: foto/imagem e quadro de vídeo viram PNG
// transparente novo na biblioteca — vídeo inteiro quadro a quadro fica
// pra depois (custo de exportação no Celeron inviabiliza agora).
"use client";

/** Aplica a máscara alfa (0..255 por pixel) sobre o RGBA original. */
export function applyAlphaMask(
  rgba: Uint8ClampedArray,
  mask: Uint8Array | Uint8ClampedArray,
  opts?: { feather?: boolean }
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const pixels = Math.min(mask.length, Math.floor(rgba.length / 4));
  for (let i = 0; i < pixels; i++) {
    // matting já vem suave; o clamp corta o véu cinza do fundo
    let a = mask[i];
    if (a < 12) a = 0;
    else if (a > 243) a = 255;
    out[i * 4 + 3] = Math.round((out[i * 4 + 3] * a) / 255);
  }
  void opts;
  return out;
}

/** Cobertura do assunto (fração de pixels visíveis) — sanity check. */
export function maskCoverage(mask: Uint8Array | Uint8ClampedArray): number {
  if (!mask.length) return 0;
  let sum = 0;
  for (const v of mask) sum += v / 255;
  return sum / mask.length;
}

let segmenterPromise: Promise<unknown> | null = null;

async function loadSegmenter(onProgress?: (pct: number) => void): Promise<CallableFunction> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      const { configureTransformersEnv } = await import("./ortWasm");
      configureTransformersEnv(env);
      return pipeline("background-removal" as never, "Xenova/modnet", {
        dtype: "q8",
        device: "wasm",
        progress_callback: (p: { status?: string; loaded?: number; total?: number }) => {
          if (p?.status === "progress" && p.total) onProgress?.(p.loaded! / p.total);
        },
      } as never);
    })().catch((e) => {
      segmenterPromise = null;
      throw e;
    });
  }
  return segmenterPromise as Promise<CallableFunction>;
}

/**
 * Remove o fundo de uma imagem (blob) e devolve PNG transparente.
 * Roda 100% local; primeira vez baixa o modelo (~7MB) e cacheia.
 */
export async function removeBackground(
  imageBlob: Blob,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const segmenter = await loadSegmenter(onProgress);
  const url = URL.createObjectURL(imageBlob);
  try {
    const output = (await segmenter(url)) as
      | { width: number; height: number; data: Uint8ClampedArray; channels?: number }
      | Array<{ width: number; height: number; data: Uint8ClampedArray; channels?: number }>;
    const img = Array.isArray(output) ? output[0] : output;
    if (!img?.data?.length) throw new Error("o modelo não devolveu imagem");
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas indisponível");
    const channels = img.channels ?? 4;
    let rgba: Uint8ClampedArray;
    if (channels === 4) {
      rgba = new Uint8ClampedArray(img.data);
    } else {
      // RGB + máscara separada não é o formato do MODNet; converte por segurança
      rgba = new Uint8ClampedArray(img.width * img.height * 4);
      for (let i = 0; i < img.width * img.height; i++) {
        rgba[i * 4] = img.data[i * channels];
        rgba[i * 4 + 1] = img.data[i * channels + 1];
        rgba[i * 4 + 2] = img.data[i * channels + 2];
        rgba[i * 4 + 3] = 255;
      }
    }
    ctx.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, img.width, img.height), 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("não consegui gerar o PNG"))),
        "image/png"
      )
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
