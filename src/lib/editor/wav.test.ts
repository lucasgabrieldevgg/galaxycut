// encodeWav: o cabeçalho RIFF/WAVE tem que ser válido em qualquer leitor,
// e as amostras têm que clampar direitinho em ±1.
import { afterEach, describe, expect, it, vi } from "vitest";
import { encodeWav } from "./wav";

function fakeBuffer(channels: Float32Array[], sampleRate: number): AudioBuffer {
  return {
    numberOfChannels: channels.length,
    length: channels[0].length,
    sampleRate,
    getChannelData: (i: number) => channels[i],
  } as unknown as AudioBuffer;
}

describe("encodeWav", () => {
  it("gera cabeçalho RIFF/WAVE PCM 16-bit correto", async () => {
    const blob = encodeWav(fakeBuffer([new Float32Array(10)], 48000),);
    const ab = await blob.arrayBuffer();
    const v = new DataView(ab);
    const tag = (off: number) => String.fromCharCode(...new Uint8Array(ab, off, 4));
    expect(tag(0)).toBe("RIFF");
    expect(v.getUint32(4, true)).toBe(36 + 10 * 2); // 10 amostras mono de 2 bytes
    expect(tag(8)).toBe("WAVE");
    expect(v.getUint16(20, true)).toBe(1); // PCM
    expect(v.getUint16(22, true)).toBe(1); // mono
    expect(v.getUint32(24, true)).toBe(48000);
    expect(v.getUint16(34, true)).toBe(16); // bits
    expect(tag(36)).toBe("data");
  });

  it("clampa amostras no range int16 e codifica os extremos", async () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1, 2, -2]);
    const blob = encodeWav(fakeBuffer([samples], 44100));
    const v = new DataView(await blob.arrayBuffer());
    expect(v.getInt16(44, true)).toBe(0);
    expect(v.getInt16(46, true)).toBe(Math.floor(0.5 * 0x7fff));
    expect(v.getInt16(48, true)).toBe(Math.floor(-0.5 * 0x8000));
    expect(v.getInt16(50, true)).toBe(0x7fff); // +1
    expect(v.getInt16(52, true)).toBe(-0x8000); // -1
    expect(v.getInt16(54, true)).toBe(0x7fff); // +2 clampa
    expect(v.getInt16(56, true)).toBe(-0x8000); // -2 clampa
  });
});

// C-02: decodeAudioOf NUNCA devolve silêncio inventado quando não consegue
// decodificar — silêncio falso fazia o detector marcar o arquivo inteiro e
// oferecer apagar tudo, e o "extrair áudio" gerar WAV mudo. Erro claro sobe.
describe("decodeAudioOf (C-02)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  async function loadWithFakeBrowser(opts: {
    directDecode: () => Promise<unknown>;
    makeVideo: () => Record<string, unknown>;
  }) {
    vi.resetModules();
    class FakeAudioContext {
      state = "running";
      decodeAudioData = opts.directDecode;
      createBuffer(chans: number, len: number, sr: number) {
        const ch = new Float32Array(len);
        return {
          numberOfChannels: chans,
          length: len,
          sampleRate: sr,
          duration: len / sr,
          getChannelData: () => ch,
        };
      }
      resume() {
        return Promise.resolve();
      }
    }
    let video: Record<string, unknown> | null = null;
    vi.stubGlobal("window", { AudioContext: FakeAudioContext });
    vi.stubGlobal("document", {
      createElement: () => {
        video = opts.makeVideo();
        return video;
      },
    });
    const mod = (await import("./wav")) as unknown as {
      decodeAudioOf: (b: Blob, d?: number) => Promise<AudioBuffer>;
      AudioDecodeError?: new (code: string, msg: string) => Error & { code: string };
    };
    return { mod, getVideo: () => video };
  }

  const baseVideo = () => ({
    src: "",
    muted: false,
    preload: "",
    duration: 30,
    remove: () => undefined,
    onerror: null as null | (() => void),
    onloadedmetadata: null as null | (() => void),
  });

  it("decodificação direta ok devolve o buffer real", async () => {
    const real = { duration: 3 } as AudioBuffer;
    const { mod } = await loadWithFakeBrowser({
      directDecode: () => Promise.resolve(real),
      makeVideo: baseVideo,
    });
    await expect(mod.decodeAudioOf(new Blob(["x"]), 30)).resolves.toBe(real);
  });

  it("direta e fallback falham → rejeita com AudioDecodeError, sem buffer de silêncio", async () => {
    const { mod, getVideo } = await loadWithFakeBrowser({
      directDecode: () => Promise.reject(new Error("EncodingError")),
      makeVideo: baseVideo,
    });
    const promise = mod.decodeAudioOf(new Blob(["x"]), 30);
    // espera o fallback criar o <video> e simula o erro de leitura dele
    await vi.waitFor(() => expect(getVideo()).not.toBeNull());
    (getVideo()!.onerror as () => void)();
    await expect(promise).rejects.toThrow(/não consegui decodificar/i);
    await expect(promise).rejects.toMatchObject({ code: "decode-failed" });
    expect(mod.AudioDecodeError).toBeTypeOf("function");
  });

  it("arquivo sem faixa de áudio → erro próprio (não é silêncio detectável)", async () => {
    const { mod, getVideo } = await loadWithFakeBrowser({
      directDecode: () => Promise.reject(new Error("EncodingError")),
      makeVideo: () => ({
        ...baseVideo(),
        captureStream: () => ({ getAudioTracks: () => [] }),
      }),
    });
    const promise = mod.decodeAudioOf(new Blob(["x"]), 30);
    await vi.waitFor(() => expect(getVideo()).not.toBeNull());
    (getVideo()!.onloadedmetadata as () => void)();
    await expect(promise).rejects.toThrow(/não tem faixa de áudio/i);
    await expect(promise).rejects.toMatchObject({ code: "no-audio-track" });
  });
});
