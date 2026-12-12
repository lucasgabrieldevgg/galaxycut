// E2E (portão da Fase 1) — criar projeto → cortar → salvar/reabrir → exportar,
// verificando o ARQUIVO gerado, não só o estado interno.
//
// Nível honesto deste teste: integração headless (vitest/Node), SEM navegador.
// O que é código REAL do produto aqui: store (zustand), splitAt/deleteClip/
// closeAllGaps, addClipFromMedia, snapshot salvar/reabrir, exportWav →
// renderAudioMix (escalonamento dos clipes) → encodeWavFromBuffer, e o
// encodeWav que gera a mídia-fonte. O que é FAKE (só a plataforma, que o Node
// não tem): AudioContext.decodeAudioData (lê o WAV PCM gerado) e
// OfflineAudioContext (soma as fontes agendadas com ganho, como o navegador
// faria). WebCodecs/canvas/UI NÃO são cobertos — isso exige navegador real
// (Windows/Linux) e continua pendente como camada E2E de release.
// Se o fluxo quebrar (corte errado, inPoint errado, mixagem ou WAV
// quebrados), as amostras do arquivo exportado denunciam: o miolo removido
// (0,2/0,3) não pode aparecer no WAV final.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { computeDuration, usePlayback, useProject } from "./store";
import { registry } from "./media";
import { exportWav } from "./exporter";
import { encodeWav } from "./wav";

// ---------- fake mínimo da plataforma WebAudio (só o que o mix usa) ----------

class FakeBuffer {
  duration: number;
  constructor(
    public numberOfChannels: number,
    public length: number,
    public sampleRate: number,
    private data: Float32Array[]
  ) {
    this.duration = length / sampleRate;
  }
  getChannelData(ch: number): Float32Array {
    return this.data[Math.min(ch, this.data.length - 1)];
  }
}

function decodeWavPcm16(ab: ArrayBuffer): FakeBuffer {
  const v = new DataView(ab);
  const tag = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("não é WAV");
  const chans = v.getUint16(22, true);
  const sr = v.getUint32(24, true);
  const dataBytes = v.getUint32(40, true);
  const frames = Math.floor(dataBytes / (chans * 2));
  const data = Array.from({ length: chans }, () => new Float32Array(frames));
  let off = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < chans; c++) {
      data[c][i] = v.getInt16(off, true) / 0x8000;
      off += 2;
    }
  }
  return new FakeBuffer(chans, frames, sr, data);
}

class FakeParam {
  value = 1;
  private events: { t: number; v: number; ramp: boolean }[] = [];
  setValueAtTime(v: number, t: number) {
    this.events.push({ t, v, ramp: false });
    return this;
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.events.push({ t, v, ramp: true });
    return this;
  }
  at(t: number): number {
    let cur = this.value;
    let prevT = 0;
    for (const e of [...this.events].sort((a, b) => a.t - b.t)) {
      if (t < e.t) {
        return e.ramp && e.t > prevT ? cur + ((e.v - cur) * (t - prevT)) / (e.t - prevT) : cur;
      }
      cur = e.v;
      prevT = e.t;
    }
    return cur;
  }
}

class FakeNode {
  next: FakeNode | null = null;
  connect(n: FakeNode): FakeNode {
    this.next = n;
    return n;
  }
}
class FakeGain extends FakeNode {
  gain = new FakeParam();
}
class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  playbackRate = { value: 1 };
  startAt = 0;
  offset = 0;
  dur = 0;
  constructor(private ctx: FakeOffline) {
    super();
  }
  start(when = 0, offset = 0, dur?: number) {
    this.startAt = when;
    this.offset = offset;
    this.dur = dur ?? (this.buffer ? this.buffer.duration - offset : 0);
    this.ctx.sources.push(this);
  }
}

class FakeOffline {
  destination = new FakeNode();
  sources: FakeSource[] = [];
  // worklets não existem headless: o motor já trata a falha como bypass
  audioWorklet = { addModule: async () => { throw new Error("sem worklet headless"); } };
  constructor(
    private chans: number,
    private len: number,
    private sr: number
  ) {}
  createGain() {
    return new FakeGain();
  }
  createBufferSource() {
    return new FakeSource(this);
  }
  async startRendering(): Promise<FakeBuffer> {
    const data = Array.from({ length: this.chans }, () => new Float32Array(this.len));
    for (const src of this.sources) {
      if (!src.buffer) continue;
      const gains: FakeGain[] = [];
      for (let n: FakeNode | null = src.next; n && n !== this.destination; n = n.next) {
        if (n instanceof FakeGain) gains.push(n);
      }
      const rate = src.playbackRate.value || 1;
      const endT = src.startAt + src.dur / rate;
      for (let i = 0; i < this.len; i++) {
        const t = i / this.sr;
        if (t < src.startAt || t >= endT) continue;
        const srcT = src.offset + (t - src.startAt) * rate;
        const idx = Math.floor(srcT * src.buffer.sampleRate);
        if (idx < 0 || idx >= src.buffer.length) continue;
        let g = 1;
        for (const gn of gains) g *= gn.gain.at(t);
        for (let c = 0; c < this.chans; c++) data[c][i] += src.buffer.getChannelData(c)[idx] * g;
      }
    }
    return new FakeBuffer(this.chans, this.len, this.sr, data);
  }
}

class FakeAudioContext {
  async decodeAudioData(ab: ArrayBuffer): Promise<FakeBuffer> {
    return decodeWavPcm16(ab);
  }
  async close() {}
}

const g = globalThis as unknown as { window?: unknown };
let savedWindow: unknown;
beforeAll(() => {
  savedWindow = g.window;
  g.window = { AudioContext: FakeAudioContext, OfflineAudioContext: FakeOffline };
});
afterAll(() => {
  g.window = savedWindow;
  registry.drop("media-e2e");
});

// ---------- o fluxo ----------

describe("E2E headless — criar → cortar → salvar/reabrir → exportar WAV", () => {
  it("o arquivo exportado contém só os trechos que sobraram do corte", async () => {
    const SR = 48000;
    // mídia-fonte de 4s gerada pelo encodeWav REAL: cada segundo tem um nível
    // distinto (0,1 / 0,2 / 0,3 / 0,4) pra denunciar trecho errado no arquivo
    const srcData = new Float32Array(4 * SR);
    [0.1, 0.2, 0.3, 0.4].forEach((amp, sec) => srcData.fill(amp, sec * SR, (sec + 1) * SR));
    const srcBlob = encodeWav(new FakeBuffer(1, srcData.length, SR, [srcData]) as unknown as AudioBuffer);
    registry.put("media-e2e", srcBlob, { persist: false });

    // 1) criar projeto + adicionar a mídia na timeline
    const s = useProject.getState();
    s.clearProject();
    s.setProject({ name: "E2E Fase 1", width: 1080, height: 1920, fps: 30 });
    s.addMedia({ id: "media-e2e", name: "tom.wav", kind: "audio", duration: 4, width: 0, height: 0 });
    const clip = useProject.getState().addClipFromMedia("media-e2e");
    expect(clip).toBeTruthy();
    expect(useProject.getState().clips).toHaveLength(1);

    // 2) cortar: fatiar em 1s e 3s, apagar o miolo (1s–3s) e fechar o vão
    useProject.getState().splitAt(1);
    const right = useProject.getState().clips.find((c) => c.start === 1);
    expect(right).toBeTruthy();
    useProject.getState().select(right!.id);
    useProject.getState().splitAt(3);
    const middle = useProject.getState().clips.find((c) => c.start === 1 && c.duration === 2);
    expect(middle).toBeTruthy();
    useProject.getState().deleteClip(middle!.id);
    useProject.getState().closeAllGaps();
    const edited = [...useProject.getState().clips].sort((a, b) => a.start - b.start);
    expect(edited.map((c) => [c.start, c.duration, c.inPoint])).toEqual([
      [0, 1, 0],
      [1, 1, 3],
    ]);

    // 3) salvar e reabrir (snapshot serializado, como o autosave faz)
    const st = useProject.getState();
    const snap = JSON.parse(
      JSON.stringify({ project: st.project, tracks: st.tracks, clips: st.clips, media: st.media, folders: st.folders })
    );
    useProject.getState().clearProject();
    expect(useProject.getState().clips).toHaveLength(0);
    useProject.getState().loadSnapshot(snap);
    expect(useProject.getState().clips).toHaveLength(2);
    expect(useProject.getState().project.name).toBe("E2E Fase 1");

    // 4) exportar e verificar o ARQUIVO
    usePlayback.getState().setDuration(computeDuration(useProject.getState().clips));
    const progress: number[] = [];
    const out = await exportWav((p) => progress.push(p));
    expect(out.ext).toBe("wav");
    expect(out.mime).toBe("audio/wav");
    expect(progress[progress.length - 1]).toBe(1);

    const buf = decodeWavPcm16(await out.blob.arrayBuffer());
    expect(buf.sampleRate).toBe(SR);
    expect(buf.numberOfChannels).toBe(2);
    expect(buf.duration).toBeCloseTo(2, 2); // 4s − miolo de 2s

    const meanAbs = (a: number, b: number) => {
      const ch = buf.getChannelData(0);
      let sum = 0;
      const i0 = Math.floor(a * SR);
      const i1 = Math.floor(b * SR);
      for (let i = i0; i < i1; i++) sum += Math.abs(ch[i]);
      return sum / (i1 - i0);
    };
    expect(meanAbs(0.1, 0.9)).toBeCloseTo(0.1, 2); // 1º segundo que sobrou
    expect(meanAbs(1.1, 1.9)).toBeCloseTo(0.4, 2); // último segundo, colado
    // o miolo removido (0,2 e 0,3) não aparece em nenhum trecho do arquivo
    for (let a = 0; a < 2; a += 0.25) {
      const m = meanAbs(a + 0.02, a + 0.23);
      expect(Math.abs(m - 0.2), `trecho ${a}s`).toBeGreaterThan(0.05);
      expect(Math.abs(m - 0.3), `trecho ${a}s`).toBeGreaterThan(0.05);
    }
  });

  it("timeline vazia não exporta (erro claro, sem arquivo fantasma)", async () => {
    useProject.getState().clearProject();
    usePlayback.getState().setDuration(0);
    await expect(exportWav(() => {})).rejects.toThrow(/Timeline vazia/);
  });
});
