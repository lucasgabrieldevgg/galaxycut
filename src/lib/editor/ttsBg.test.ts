// TTS (chunk + WAV) e remoção de fundo (máscara) — lógica pura.
import { describe, expect, it } from "vitest";
import { chunkTtsText, mergeWavs, parseWav, TTS_VOICES } from "./tts";
import { applyAlphaMask, maskCoverage } from "./bgRemove";

function makeWav(samples: number, sampleRate = 22050): Uint8Array {
  const data = new Uint8Array(samples * 2);
  const out = new Uint8Array(44 + data.length);
  const view = new DataView(out.buffer);
  const tag = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[off + i] = s.charCodeAt(i);
  };
  tag(0, "RIFF"); view.setUint32(4, 36 + data.length, true); tag(8, "WAVE");
  tag(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true);
  view.setUint16(34, 16, true); tag(36, "data"); view.setUint32(40, data.length, true);
  out.set(data, 44);
  return out;
}

describe("chunkTtsText", () => {
  it("agrupa frases até o limite e quebra frase gigante", () => {
    expect(chunkTtsText("")).toEqual([]);
    expect(chunkTtsText("Oi pessoal! Hoje tem novidade.")).toEqual([
      "Oi pessoal! Hoje tem novidade.",
    ]);
    const long = "palavra ".repeat(80).trim() + ".";
    const chunks = chunkTtsText(long, 100);
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(101);
  });

  it("vozes pt-BR com tamanho declarado (notebook fraco primeiro)", () => {
    expect(TTS_VOICES[0].id).toContain("pt_BR");
    expect(TTS_VOICES[0].sizeMb).toBeLessThan(TTS_VOICES[1].sizeMb);
  });
});

describe("mergeWavs", () => {
  it("junta frases com respiro e cabeçalho válido", () => {
    const merged = mergeWavs([makeWav(2205), makeWav(2205)], 0.1)!;
    const parsed = parseWav(merged)!;
    expect(parsed.sampleRate).toBe(22050);
    // 0.1s + 0.1s de respiro + 0.1s = 0.3s de PCM 16-bit mono
    expect(parsed.data.length).toBe(2205 * 2 * 2 + Math.round(22050 * 2 * 0.1));
    expect(parseWav(new Uint8Array(10))).toBeNull();
    expect(mergeWavs([])).toBeNull();
  });
});

describe("applyAlphaMask", () => {
  it("fundo some, assunto fica, véu cinza é cortado", () => {
    const rgba = new Uint8ClampedArray([
      255, 0, 0, 255, // assunto
      0, 255, 0, 255, // fundo
      0, 0, 255, 255, // borda (véu)
    ]);
    const out = applyAlphaMask(rgba, new Uint8Array([255, 0, 8]));
    expect(out[3]).toBe(255);
    expect(out[7]).toBe(0);
    expect(out[11]).toBe(0);
    expect(maskCoverage(new Uint8Array([255, 0]))).toBe(0.5);
  });
});
