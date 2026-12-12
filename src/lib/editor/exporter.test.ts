// C-01: a exportação só pode oferecer/entregar formato de verdade.
// MOV/MKV eram MP4/WebM com a extensão trocada; MP3 era WAV renomeado.
import { describe, expect, it } from "vitest";
import { exportVideo, listVideoFormats, type VideoFormat } from "./exporter";

describe("listVideoFormats (C-01)", () => {
  it("só lista MP4 e WebM (VP9/VP8), sem MOV/MKV", () => {
    const formats = listVideoFormats();
    expect(formats.map((f) => f.id)).toEqual(["mp4", "webm9", "webm8"]);
    for (const f of formats) {
      expect(`${f.label} ${f.hint}`).not.toMatch(/\bMOV\b|\bMKV\b|QuickTime|Matroska/i);
    }
  });
});

describe("exportVideo (C-01)", () => {
  it.each(["mov", "mkv", "mp3", "avi"])(
    "recusa %s com erro claro em vez de renomear o contêiner",
    async (fmt) => {
      await expect(
        exportVideo(
          { shortSide: 720, fps: 30, bitrate: 1_000_000, format: fmt as VideoFormat },
          () => undefined
        )
      ).rejects.toThrow(/não suportado/i);
    }
  );
});
