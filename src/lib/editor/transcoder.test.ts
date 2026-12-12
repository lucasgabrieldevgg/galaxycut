// C-01: o conversor só pode oferecer/entregar formato de verdade.
// MP3/MOV/MKV/AVI eram contêiner renomeado (WAV/MP4/WebM por dentro) e o
// fallback entregava o arquivo original com extensão nova dizendo "Concluído!".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const decodeMock = vi.hoisted(() => vi.fn());

vi.mock("./wav", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./wav")>();
  return { ...actual, decodeAudioOf: decodeMock };
});

import { TRANSCODE_FORMATS, transcodeMedia, type TranscodeFormat } from "./transcoder";
import { registry } from "./media";
import type { MediaMeta } from "./types";

function fakeBuffer(): AudioBuffer {
  const ch = new Float32Array(4800).fill(0.25);
  return {
    numberOfChannels: 1,
    length: ch.length,
    sampleRate: 48000,
    duration: ch.length / 48000,
    getChannelData: () => ch,
  } as unknown as AudioBuffer;
}

function sourceMeta(id: string): MediaMeta {
  return {
    id,
    name: "video-original.mkv",
    kind: "video",
    duration: 2,
    width: 640,
    height: 360,
    source: "local",
  } as MediaMeta;
}

describe("TRANSCODE_FORMATS (C-01)", () => {
  it("só oferece formatos que o projeto realmente gera: MP4, WebM, GIF e WAV", () => {
    expect(TRANSCODE_FORMATS.map((f) => f.id)).toEqual(["mp4", "webm", "gif", "wav"]);
    for (const f of TRANSCODE_FORMATS) {
      expect(f.ext).toBe(f.id);
      expect(f.label.toLowerCase()).not.toMatch(/mp3|mov|mkv|avi/);
    }
  });
});

describe("transcodeMedia (C-01/C-02)", () => {
  beforeEach(() => {
    decodeMock.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("converter para WAV entrega WAV de verdade (assinatura RIFF/WAVE)", async () => {
    const id = "src-wav";
    registry.put(id, new Blob(["original"], { type: "video/x-matroska" }));
    decodeMock.mockResolvedValue(fakeBuffer());

    const res = await transcodeMedia(sourceMeta(id), "wav");

    const bytes = new Uint8Array(await res.blob.arrayBuffer());
    const tag = (off: number) => String.fromCharCode(...bytes.slice(off, off + 4));
    expect(tag(0)).toBe("RIFF");
    expect(tag(8)).toBe("WAVE");
    expect(res.blob.type).toBe("audio/wav");
    expect(res.meta.name).toBe("video-original.wav");
  });

  it.each(["mp3", "mov", "mkv", "avi"])(
    "recusa %s com erro claro em vez de entregar contêiner renomeado, e preserva o original",
    async (fmt) => {
      const id = `src-${fmt}`;
      const original = new Blob(["original"], { type: "video/mp4" });
      registry.put(id, original);

      await expect(
        transcodeMedia(sourceMeta(id), fmt as TranscodeFormat)
      ).rejects.toThrow(/não suportado/i);
      expect(registry.getBlob(id)).toBe(original);
    }
  );

  it("falha de decodificação ao extrair WAV vira erro e preserva o original (nada de WAV mudo)", async () => {
    const id = "src-decode-fail";
    const original = new Blob(["original"], { type: "video/x-matroska" });
    registry.put(id, original);
    decodeMock.mockRejectedValue(
      new Error("Não consegui decodificar o áudio deste arquivo. O arquivo original não foi alterado.")
    );

    await expect(transcodeMedia(sourceMeta(id), "wav")).rejects.toThrow(/decodificar/i);
    expect(registry.getBlob(id)).toBe(original);
  });

  it("sem WebCodecs, converter vídeo falha com erro claro — nunca devolve o original renomeado", async () => {
    const id = "src-no-webcodecs";
    const original = new Blob(["original"], { type: "video/x-matroska" });
    registry.put(id, original);
    decodeMock.mockResolvedValue(fakeBuffer());

    const fakeVideo = {
      src: "",
      muted: false,
      preload: "",
      playsInline: false,
      readyState: 4,
      duration: 2,
      videoWidth: 640,
      videoHeight: 360,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      pause: () => undefined,
    };
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: () => undefined }),
      toDataURL: () => "",
    };
    vi.stubGlobal("document", {
      createElement: (tag: string) => (tag === "canvas" ? fakeCanvas : fakeVideo),
    });

    await expect(transcodeMedia(sourceMeta(id), "mp4")).rejects.toThrow(/original foi mantido/i);
    expect(registry.getBlob(id)).toBe(original);
  });
});
