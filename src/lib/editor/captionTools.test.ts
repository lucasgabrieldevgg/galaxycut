// Busca/substituição em legendas + VTT (Fase 3).
import { describe, expect, it } from "vitest";
import { buildVtt, replaceInCaptions, searchCaptions } from "./captionTools";
import { defaultTextProps, makeClip, type Clip } from "./types";

function cap(start: number, content: string, words?: { w: string; s: number; e: number }[]): Clip {
  return makeClip({
    kind: "text",
    trackId: "T-texto",
    start,
    duration: 2,
    isCaption: true,
    text: { ...defaultTextProps(), content, words },
  });
}

describe("searchCaptions", () => {
  const clips = [
    cap(0, "O Call of Duti é insano"),
    cap(2, "legénda com acento"),
    makeClip({ kind: "text", trackId: "T-texto", start: 4, duration: 2, text: { ...defaultTextProps(), content: "título manual call" } }),
  ];

  it("acha sem acento/caixa e ignora texto manual (não-legenda)", () => {
    expect(searchCaptions(clips, "call").map((h) => h.start)).toEqual([0]);
    expect(searchCaptions(clips, "legenda")).toHaveLength(1);
    expect(searchCaptions(clips, "")).toEqual([]);
  });

  it("ranges apontam pro texto original", () => {
    const [hit] = searchCaptions(clips, "duti");
    expect(hit.text.slice(hit.ranges[0][0], hit.ranges[0][1])).toBe("Duti");
  });
});

describe("replaceInCaptions", () => {
  it("substitui mantendo tempos do karaokê quando a contagem bate", () => {
    const words = [
      { w: "Call", s: 0, e: 0.5 },
      { w: "of", s: 0.5, e: 0.8 },
      { w: "Duti", s: 0.8, e: 1.4 },
    ];
    const [patch] = replaceInCaptions([cap(0, "Call of Duti", words)], "duti", "Duty");
    expect(patch.content).toBe("Call of Duty");
    expect(patch.words?.[2]).toEqual({ w: "Duty", s: 0.8, e: 1.4 });
  });

  it("contagem diferente reestima tempos dentro do clipe", () => {
    const words = [{ w: "oi", s: 0, e: 1 }];
    const [patch] = replaceInCaptions([cap(0, "oi", words)], "oi", "oi pessoal");
    expect(patch.words).toHaveLength(2);
    expect(patch.words![1].e).toBeLessThanOrEqual(2.001);
  });

  it("sem casamento = sem patch", () => {
    expect(replaceInCaptions([cap(0, "abc")], "xyz", "q")).toEqual([]);
  });
});

describe("buildVtt", () => {
  it("cabeçalho, ponto decimal e clamp de sobreposição", () => {
    const vtt = buildVtt([cap(0, "primeira"), cap(1, "segunda")]);
    expect(vtt.startsWith("WEBVTT")).toBe(true);
    expect(vtt).toContain("00:00:00.000 --> 00:00:01.000");
    expect(vtt).toContain("00:00:01.000 --> 00:00:03.000");
  });

  it("sem legenda = vazio (UI avisa, não baixa arquivo oco)", () => {
    expect(buildVtt([])).toBe("");
  });
});
