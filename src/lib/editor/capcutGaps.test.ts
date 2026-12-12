// Lacunas CapCut: beat sync, auto-reframe, presets e guiado — lógica pura.
import { describe, expect, it } from "vitest";
import { detectBeats, snapStartsToBeats } from "./beat";
import { reframeTransform, saliencyCenter } from "./reframe";
import { SHORTS_PRESETS, presetById } from "./shortsPresets";
import { currentGuidedStep, guidedProgress, guidedSteps } from "./guidedShort";
import { CAPTION_PRESETS, defaultTextProps, makeClip } from "./types";

/** trilha de cliques sintética: bumbo a cada batida */
function clickTrack(bpm: number, seconds: number, sampleRate = 16000): Float32Array {
  const pcm = new Float32Array(seconds * sampleRate);
  const period = 60 / bpm;
  for (let t = 0.25; t < seconds; t += period) {
    const start = Math.floor(t * sampleRate);
    for (let i = 0; i < 800 && start + i < pcm.length; i++) {
      pcm[start + i] = Math.sin((i / sampleRate) * 2 * Math.PI * 120) * Math.exp(-i / 200);
    }
  }
  return pcm;
}

describe("detectBeats", () => {
  it("acha 120 BPM num clique sintético", () => {
    const grid = detectBeats(clickTrack(120, 12), 16000);
    expect(grid).not.toBeNull();
    expect(Math.abs(grid!.bpm - 120)).toBeLessThan(3);
    expect(grid!.beats.length).toBeGreaterThan(15);
    // batidas perto dos cliques (0.25 + n*0.5)
    const near = grid!.beats.filter((b) => Math.abs(((b - 0.25) % 0.5 + 0.5) % 0.5) < 0.06 || Math.abs(((b - 0.25) % 0.5 + 0.5) % 0.5) > 0.44);
    expect(near.length / grid!.beats.length).toBeGreaterThan(0.8);
  });

  it("acha 90 BPM e recusa silêncio", () => {
    const grid = detectBeats(clickTrack(90, 14), 16000);
    expect(Math.abs(grid!.bpm - 90)).toBeLessThan(3);
    expect(detectBeats(new Float32Array(16000 * 5), 16000)).toBeNull();
  });
});

describe("snapStartsToBeats", () => {
  it("encosta na batida sem sobrepor o vizinho", () => {
    const clips = [
      { id: "a", trackId: "V1", start: 0.1, duration: 0.9 },
      { id: "b", trackId: "V1", start: 1.08, duration: 0.9 },
      { id: "c", trackId: "V1", start: 3.4, duration: 1 },
    ];
    const moves = snapStartsToBeats(clips, [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    expect(moves).toContainEqual({ clipId: "a", from: 0.1, to: 0 });
    expect(moves).toContainEqual({ clipId: "b", from: 1.08, to: 1 });
    expect(moves.find((m) => m.clipId === "c")?.to).toBe(3.5);
  });

  it("longe de batida não mexe", () => {
    const moves = snapStartsToBeats(
      [{ id: "a", trackId: "V1", start: 0.25, duration: 1 }],
      [0, 1, 2],
      0.1
    );
    expect(moves).toEqual([]);
  });
});

describe("reframe", () => {
  it("saliência acha o bloco contrastante fora do centro", () => {
    const W = 64;
    const H = 36;
    const rgba = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      rgba[i * 4] = 30; rgba[i * 4 + 1] = 30; rgba[i * 4 + 2] = 30; rgba[i * 4 + 3] = 255;
    }
    // bloco branco à direita
    for (let y = 10; y < 26; y++) {
      for (let x = 44; x < 58; x++) {
        const i = (y * W + x) * 4;
        rgba[i] = 255; rgba[i + 1] = 255; rgba[i + 2] = 255;
      }
    }
    const s = saliencyCenter(rgba, W, H);
    expect(s.cx).toBeGreaterThan(0.6);
    expect(s.source).toBe("saliency");
  });

  it("imagem chapada cai no centro; transform cobre e clampaa", () => {
    const flat = new Uint8ClampedArray(32 * 32 * 4).fill(128);
    expect(saliencyCenter(flat, 32, 32).source).toBe("center");
    const r = reframeTransform(
      { cx: 0.85, cy: 0.5, w: 0.2, h: 0.4, source: "face" },
      1920, 1080, 1080, 1920
    );
    expect(r.scale).toBeGreaterThan(3); // cover 16:9→9:16
    expect(r.x).toBeLessThan(0); // assunto à direita → mídia anda pra esquerda
    // clamp: nunca mostra vazio (deslocamento máximo = (drawnW-1))
    expect(Math.abs(r.x)).toBeLessThanOrEqual((1920 * (1920 / 1080) / 1080 - 1) + 0.01);
  });
});

describe("presets de Shorts", () => {
  it("todo preset usa estilo de legenda que existe", () => {
    const ids = new Set(CAPTION_PRESETS.map((p) => p.id));
    for (const p of SHORTS_PRESETS) expect(ids.has(p.captionPresetId)).toBe(true);
    expect(presetById("galaxiatop")?.project).toEqual({ width: 1080, height: 1920, fps: 30 });
    expect(presetById("nada")).toBeNull();
  });
});

describe("primeiro Short guiado", () => {
  it("progresso vem do estado real", () => {
    const empty = guidedSteps([], []);
    expect(currentGuidedStep(empty)).toBe(0);
    expect(guidedProgress(empty)).toBe(0);
    const clips = [
      makeClip({ kind: "video", trackId: "V1", start: 0, duration: 5, mediaId: "m1" }),
      makeClip({ kind: "text", trackId: "T-texto", start: 0, duration: 1, isCaption: true, text: { ...defaultTextProps(), content: "oi" } }),
      makeClip({ kind: "text", trackId: "T-texto", start: 0, duration: 1, text: { ...defaultTextProps(), content: "GANCHO" } }),
    ];
    const steps = guidedSteps(clips, [{ id: "m1", name: "v", kind: "video", duration: 5, width: 1, height: 1 }]);
    expect(guidedProgress(steps)).toBe(1);
    expect(steps[currentGuidedStep(steps)].id).toBe("export");
  });
});
