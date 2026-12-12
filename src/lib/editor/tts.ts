// GalaxyCut — TTS pt-BR local (lacuna CapCut P0).
// Motor: Piper via WASM (@realtimex/piper-tts-web, MIT) — gera WAV de
// verdade, que entra na timeline e EXPORTA junto. Voz baixa 1× e fica
// em cache (OPFS): Edresson low ~20MB (notebook fraco), Faber medium
// ~63MB (mais natural). Kokoro-82M foi avaliado e descartado pro MVP:
// modelo bem maior e vozes pt-BR fracas perto do Piper dedicado.
// Fallback honesto: speechSynthesis só TOCA (não dá pra capturar o
// áudio pra exportar) — a UI diz isso, nunca finge que virou clipe.
"use client";

export interface TtsVoice {
  id: string;
  nameKey: string;
  sizeMb: number;
  quality: "low" | "medium";
}

export const TTS_VOICES: TtsVoice[] = [
  { id: "pt_BR-edresson-low", nameKey: "tts.voiceEdresson", sizeMb: 20, quality: "low" },
  { id: "pt_BR-faber-medium", nameKey: "tts.voiceFaber", sizeMb: 63, quality: "medium" },
];

/** Quebra o texto em frases curtas (Piper rende melhor e o progresso anda). */
export function chunkTtsText(text: string, maxChars = 220): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…]+[.!?…]*/g) ?? [clean];
  const chunks: string[] = [];
  let cur = "";
  for (const s of sentences) {
    const part = s.trim();
    if (!part) continue;
    if (part.length > maxChars) {
      if (cur) chunks.push(cur);
      cur = "";
      // frase gigante: corta nas vírgulas/espaços
      let rest = part;
      while (rest.length > maxChars) {
        let cut = rest.lastIndexOf(", ", maxChars);
        if (cut < maxChars * 0.4) cut = rest.lastIndexOf(" ", maxChars);
        if (cut <= 0) cut = maxChars;
        chunks.push(rest.slice(0, cut + 1).trim());
        rest = rest.slice(cut + 1).trim();
      }
      if (rest) cur = rest;
      continue;
    }
    if (cur && cur.length + part.length + 1 > maxChars) {
      chunks.push(cur);
      cur = part;
    } else {
      cur = cur ? `${cur} ${part}` : part;
    }
  }
  if (cur) chunks.push(cur);
  return chunks.filter(Boolean);
}

interface WavParts {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  data: Uint8Array;
}

/** Lê o cabeçalho de um WAV PCM (o formato que o Piper devolve). */
export function parseWav(bytes: Uint8Array): WavParts | null {
  if (bytes.length < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (off: number) => String.fromCharCode(...bytes.subarray(off, off + 4));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let channels = 1;
  let sampleRate = 22050;
  let bitsPerSample = 16;
  let data: Uint8Array | null = null;
  let off = 12;
  while (off + 8 <= bytes.length) {
    const id = tag(off);
    const size = view.getUint32(off + 4, true);
    if (id === "fmt ") {
      channels = view.getUint16(off + 10, true);
      sampleRate = view.getUint32(off + 12, true);
      bitsPerSample = view.getUint16(off + 22, true);
    } else if (id === "data") {
      data = bytes.subarray(off + 8, Math.min(bytes.length, off + 8 + size));
      break;
    }
    off += 8 + size + (size % 2);
  }
  if (!data) return null;
  return { sampleRate, channels, bitsPerSample, data };
}

/** Junta WAVs PCM do mesmo formato num só, com respiro entre frases. */
export function mergeWavs(parts: Uint8Array[], gapSec = 0.18): Uint8Array | null {
  const parsed = parts.map(parseWav).filter((p): p is WavParts => !!p);
  if (!parsed.length) return null;
  const { sampleRate, channels, bitsPerSample } = parsed[0];
  const bytesPerSec = sampleRate * channels * (bitsPerSample / 8);
  const gap = new Uint8Array(Math.round(bytesPerSec * gapSec));
  const totalData =
    parsed.reduce((a, p) => a + p.data.length, 0) + gap.length * (parsed.length - 1);
  const out = new Uint8Array(44 + totalData);
  const view = new DataView(out.buffer);
  const writeTag = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[off + i] = s.charCodeAt(i);
  };
  writeTag(0, "RIFF");
  view.setUint32(4, 36 + totalData, true);
  writeTag(8, "WAVE");
  writeTag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, bytesPerSec, true);
  view.setUint16(32, channels * (bitsPerSample / 8), true);
  view.setUint16(34, bitsPerSample, true);
  writeTag(36, "data");
  view.setUint32(40, totalData, true);
  let pos = 44;
  parsed.forEach((p, i) => {
    if (i > 0) {
      out.set(gap, pos);
      pos += gap.length;
    }
    out.set(p.data, pos);
    pos += p.data.length;
  });
  return out;
}

export interface TtsProgress {
  stage: "download" | "synth";
  pct: number; // 0..1
}

/**
 * Sintetiza o texto inteiro com o Piper local e devolve um Blob WAV.
 * O pacote só é importado aqui (code-splitting): quem nunca usa TTS
 * não baixa nada.
 */
export async function synthesizeTts(
  text: string,
  voiceId: string,
  onProgress?: (p: TtsProgress) => void
): Promise<Blob> {
  const chunks = chunkTtsText(text);
  if (!chunks.length) throw new Error("texto vazio");
  const { TtsSession } = await import("@realtimex/piper-tts-web");
  const session = await TtsSession.create({
    voiceId,
    progress: (p: { total: number; loaded: number }) => {
      if (p.total > 0) onProgress?.({ stage: "download", pct: Math.min(1, p.loaded / p.total) });
    },
  });
  const parts: Uint8Array[] = [];
  for (let i = 0; i < chunks.length; i++) {
    onProgress?.({ stage: "synth", pct: i / chunks.length });
    const blob = await session.predict(chunks[i]);
    parts.push(new Uint8Array(await blob.arrayBuffer()));
  }
  onProgress?.({ stage: "synth", pct: 1 });
  const merged = mergeWavs(parts);
  if (!merged) throw new Error("o motor de voz devolveu áudio inválido");
  return new Blob([merged.buffer as ArrayBuffer], { type: "audio/wav" });
}

/** Vozes do sistema em pt-BR (só pra OUVIR — não exporta). */
export function systemPtVoices(): SpeechSynthesisVoice[] {
  if (typeof speechSynthesis === "undefined") return [];
  return speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("pt"));
}

export function previewWithSystemVoice(text: string): boolean {
  if (typeof speechSynthesis === "undefined" || !text.trim()) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voice = systemPtVoices()[0];
  if (voice) u.voice = voice;
  u.lang = "pt-BR";
  speechSynthesis.speak(u);
  return true;
}
