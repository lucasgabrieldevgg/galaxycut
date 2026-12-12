// C-02: se a decodificação do áudio falha, o detector NÃO pode tratar o
// arquivo como silêncio (era isso que oferecia apagar a mídia inteira).
// O erro tem que subir pra UI avisar — nenhum trecho é sugerido.
import { beforeEach, describe, expect, it, vi } from "vitest";

const decodeMock = vi.hoisted(() => vi.fn());

vi.mock("./wav", () => ({ decodeAudioOf: decodeMock }));

import { detectSilence } from "./silence";

const OPTS = { thresholdDb: -37, minDuration: 0.45 };

describe("detectSilence (C-02)", () => {
  beforeEach(() => {
    decodeMock.mockReset();
  });

  it("falha de decodificação propaga o erro — não devolve o arquivo inteiro como silêncio", async () => {
    decodeMock.mockRejectedValue(
      new Error("Não consegui decodificar o áudio deste arquivo. O arquivo original não foi alterado.")
    );
    await expect(detectSilence(new Blob(["x"]), OPTS)).rejects.toThrow(/decodificar/i);
  });

  it("passa a duração esperada da mídia pro decodificador", async () => {
    const sr = 1000;
    const data = new Float32Array(sr * 3).fill(0.5);
    decodeMock.mockResolvedValue({
      numberOfChannels: 1,
      length: data.length,
      sampleRate: sr,
      duration: 3,
      getChannelData: () => data,
    });
    const blob = new Blob(["x"]);
    await detectSilence(blob, OPTS, 42);
    expect(decodeMock).toHaveBeenCalledWith(blob, 42);
  });

  it("áudio de verdade: acha só os trechos mudos, não o arquivo inteiro", async () => {
    const sr = 1000;
    const data = new Float32Array(sr * 3); // 1s mudo + 1s som + 1s mudo
    data.fill(0.5, sr, sr * 2);
    decodeMock.mockResolvedValue({
      numberOfChannels: 1,
      length: data.length,
      sampleRate: sr,
      duration: 3,
      getChannelData: () => data,
    });
    const spans = await detectSilence(new Blob(["x"]), OPTS);
    expect(spans).toHaveLength(2);
    expect(spans[0].start).toBeCloseTo(0, 1);
    expect(spans[0].end).toBeCloseTo(1, 0); // M-10: padding de 60ms protege o ataque da fala
    expect(spans[1].start).toBeCloseTo(2, 0);
    expect(spans[1].end).toBeCloseTo(3, 1);
  });
});
