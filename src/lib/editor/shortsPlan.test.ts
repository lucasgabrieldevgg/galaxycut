// Cérebro do GalaxyCut AI: frases, poses e plano completo com dados de mentira
// imitando um Short real (gancho + fatos + CTA).
import { describe, expect, it } from "vitest";
import { detectSentences, distributePoses, planShort, type PlanWord } from "./shortsPlan";
import { coverScale, topFractionFromY, SHORTS_TEMPLATE } from "./shortsTemplate";

function words(spec: [string, number, number][]): PlanWord[] {
  return spec.map(([w, s, e]) => ({ w, s, e }));
}

const NARRATION = words([
  ["Você", 0, 0.3], ["não", 0.3, 0.55], ["vai", 0.55, 0.8], ["acreditar!", 0.8, 1.3],
  ["Esse", 1.6, 1.9], ["jogo", 1.9, 2.2], ["esconde", 2.2, 2.6], ["um", 2.6, 2.75],
  ["segredo", 2.75, 3.2], ["absurdo.", 3.2, 3.8],
  ["Comenta", 4.1, 4.5], ["aí", 4.5, 4.7], ["embaixo!", 4.7, 5.2],
]);

describe("detectSentences", () => {
  it("pontuação fecha frase (gancho + fato + CTA)", () => {
    const s = detectSentences(NARRATION);
    expect(s).toHaveLength(3);
    expect(s[0].text).toContain("acreditar");
    expect(s[2].text).toContain("Comenta");
  });

  it("sem pontuação, pausa longa separa", () => {
    const s = detectSentences(words([
      ["oi", 0, 0.3], ["pessoal", 0.3, 0.8],
      ["hoje", 2.0, 2.4], ["tem", 2.4, 2.7], ["novidade", 2.7, 3.3],
    ]));
    expect(s).toHaveLength(2);
  });

  it("narração curtíssima = uma frase; vazio = nenhuma", () => {
    expect(detectSentences(words([["oi", 0, 0.4]]))).toHaveLength(1);
    expect(detectSentences([])).toEqual([]);
  });
});

describe("distributePoses", () => {
  it("troca por frase sem repetir a anterior", () => {
    const slots = distributePoses(detectSentences(NARRATION), 3, 5.2);
    expect(slots.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < slots.length; i++) {
      expect(slots[i].poseIndex).not.toBe(slots[i - 1].poseIndex);
      expect(slots[i].start).toBeCloseTo(slots[i - 1].end, 3);
    }
    expect(slots[0].start).toBe(0);
    expect(slots[slots.length - 1].end).toBeCloseTo(5.2, 3);
  });

  it("frase curta não troca pose antes do mínimo", () => {
    const s = detectSentences(words([
      ["a.", 0, 0.4], ["b.", 0.5, 0.9], ["c.", 1.0, 1.4], ["frase", 1.5, 2.0], ["longa.", 2.0, 3.0],
    ]));
    const slots = distributePoses(s, 4, 3.0);
    for (const slot of slots) expect(slot.end - slot.start).toBeGreaterThanOrEqual(1.19);
  });

  it("2 poses só alterna; 0 poses = vazio; offset muda o começo", () => {
    const s = detectSentences(NARRATION);
    const slots = distributePoses(s, 2, 5.2);
    for (let i = 1; i < slots.length; i++) expect(slots[i].poseIndex).not.toBe(slots[i - 1].poseIndex);
    expect(distributePoses(s, 0, 5.2)).toEqual([]);
    expect(distributePoses(s, 3, 5.2, { startOffset: 1 })[0].poseIndex).toBe(1);
  });

  it("frase longa ganha troca no meio", () => {
    const long: PlanWord[] = [];
    for (let i = 0; i < 20; i++) long.push({ w: `p${i}`, s: i * 0.5, e: i * 0.5 + 0.4 });
    long[19].w = "fim.";
    const slots = distributePoses(detectSentences(long), 3, 10);
    expect(slots.length).toBeGreaterThanOrEqual(2);
  });
});

describe("planShort", () => {
  const plan = planShort({
    voiceMediaId: "voz",
    voiceDuration: 5.2,
    words: NARRATION,
    background: { mediaId: "game", kind: "video", duration: 3, width: 1920, height: 1080 },
    music: { mediaId: "musica", duration: 60 },
    poses: [{ mediaId: "pose1" }, { mediaId: "pose2" }, { mediaId: "pose3" }],
    captionStyle: { font: "Anton, Impact, sans-serif", size: 72 },
  });

  it("monta todas as camadas do formato", () => {
    const roles = new Set(plan.clips.map((c) => c.role));
    expect(roles).toEqual(new Set(["background", "music", "voice", "pose", "caption", "hook"]));
  });

  it("gameplay curto repete cobrindo tudo; música 0.7 cortada seca", () => {
    const bg = plan.clips.filter((c) => c.role === "background");
    expect(bg.length).toBe(2); // 3s + 2.2s
    expect(bg[0].scale).toBeGreaterThan(1); // cover de 16:9 em 9:16
    const music = plan.clips.filter((c) => c.role === "music");
    expect(music).toHaveLength(1);
    expect(music[0].volume).toBe(0.7);
    expect(music[0].duration).toBeCloseTo(5.2, 3);
  });

  it("legenda karaokê 1–2 palavras a 43% da altura; gancho palavra a palavra", () => {
    const caps = plan.clips.filter((c) => c.role === "caption");
    expect(caps.length).toBeGreaterThan(3);
    for (const c of caps) {
      expect(topFractionFromY(c.y)).toBeCloseTo(0.43, 2);
      expect(c.text!.content.split(/\s+/).length).toBeLessThanOrEqual(2);
    }
    const hook = plan.clips.filter((c) => c.role === "hook");
    expect(hook.map((h) => h.text!.content)).toEqual(["VOCÊ", "NÃO", "VAI", "ACREDITAR"]);
    expect(hook[0].text!.strokeColor).toBe(SHORTS_TEMPLATE.hookStrokeColor);
  });

  it("nada começa antes de 0 nem termina depois da narração", () => {
    for (const c of plan.clips) {
      expect(c.start).toBeGreaterThanOrEqual(0);
      expect(c.start + c.duration).toBeLessThanOrEqual(5.2 + 0.001);
    }
  });

  it("sem kit avisa em vez de fingir (warnings honestos)", () => {
    const bare = planShort({
      voiceMediaId: "voz", voiceDuration: 3, words: [],
      background: null, music: null, poses: [], captionStyle: {},
    });
    expect(bare.warnings).toContain("sem-transcricao");
    expect(bare.warnings).toContain("sem-fundo");
    expect(bare.clips.map((c) => c.role)).toEqual(["voice"]);
  });
});

describe("coverScale", () => {
  it("16:9 em 9:16 amplia; já vertical fica 1", () => {
    expect(coverScale(1920, 1080, 1080, 1920)).toBeCloseTo(3.16, 1);
    expect(coverScale(1080, 1920, 1080, 1920)).toBe(1);
    expect(coverScale(0, 0, 1080, 1920)).toBe(1);
  });
});
