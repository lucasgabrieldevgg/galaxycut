// GalaxyCut — worker do Whisper (Fase 3: empacotado, sem CDN).
// Antes era uma string com import() de CDN sem SRI; agora é módulo de
// verdade: o bundler gera o chunk, o lockfile trava a versão e o WASM
// vem de public/ort/ (self-host). Protocolo igual ao anterior: job,
// stage/windowStart/windowDone/done/error.
import { pipeline, env } from "@huggingface/transformers";
import { planWindows, windowWordsToAbsolute } from "./subtitleWindows";
import { configureTransformersEnv } from "./ortWasm";

configureTransformersEnv(env);

type AsrPipeline = (
  input: Float32Array,
  opts: Record<string, unknown>
) => Promise<{ chunks?: { text: string; timestamp: [number | null, number | null] }[] }>;

const asrCache = new Map<string, AsrPipeline>();

interface WorkerRequest {
  job: number;
  type: string;
  model: string;
  lang?: string;
  pcm?: Float32Array;
}

type Reply = (o: Record<string, unknown>) => void;

// progresso de download REAL: soma os bytes de TODOS os arquivos do modelo
function downloadProgress() {
  const files = new Map<string, { loaded: number; total: number }>();
  return (p: { status?: string; file?: string; loaded?: number; total?: number }) => {
    if (p?.status === "progress" && p.file && p.total) {
      files.set(p.file, { loaded: p.loaded || 0, total: p.total });
      let loaded = 0;
      let total = 0;
      for (const f of files.values()) {
        loaded += f.loaded;
        total += f.total;
      }
      return total > 0 ? Math.min(0.999, loaded / total) : 0;
    }
    return null;
  };
}

async function loadAsr(msg: WorkerRequest, reply: Reply): Promise<AsrPipeline> {
  let asr = asrCache.get(msg.model);
  if (!asr) {
    reply({ type: "stage", stage: "download", pct: 0 });
    const prog = downloadProgress();
    asr = (await pipeline("automatic-speech-recognition", msg.model, {
      dtype: "q8",
      device: "wasm",
      progress_callback: (p: { status?: string; file?: string; loaded?: number; total?: number }) => {
        if (p?.status === "progress") {
          const pct = prog(p);
          if (pct != null) reply({ type: "stage", stage: "download", pct });
        } else if (p?.status === "ready" || p?.status === "done") {
          reply({ type: "stage", stage: "prepare", pct: 1 });
        }
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any)) as unknown as AsrPipeline;
    asrCache.set(msg.model, asr);
    reply({ type: "asrReady", model: msg.model });
  } else {
    reply({ type: "stage", stage: "prepare", pct: 1 });
  }
  return asr;
}

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  const reply: Reply = (o) => self.postMessage({ ...o, job: msg.job });
  try {
    const asr = await loadAsr(msg, reply);
    if (msg.type === "download") {
      reply({ type: "done", words: [] });
      return;
    }
    if (msg.type !== "run" || !msg.pcm) return;

    const WIN = 30;
    const OVERLAP = 0.8;
    const sr = 16000;
    const total = msg.pcm.length / sr;
    const plan = planWindows(total, WIN, OVERLAP);
    const n = plan.length;
    const allWords: { w: string; s: number; e: number }[] = [];
    let lastEnd = 0;
    for (let w = 0; w < n; w++) {
      const off = plan[w].off;
      const len = plan[w].len;
      const slice = msg.pcm.subarray(Math.round(off * sr), Math.round((off + len) * sr));
      const basePct = 0.1 + 0.85 * (w / n);
      const rangePct = 0.85 / n;
      reply({ type: "windowStart", pct: basePct, range: rangePct, window: w + 1, windows: n });
      const t0 = performance.now();
      const out = await asr(slice, {
        language: msg.lang === "auto" ? null : msg.lang,
        task: "transcribe",
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: "word",
      });
      const secs = (performance.now() - t0) / 1000;
      reply({ type: "windowDone", pct: basePct + rangePct, window: w + 1, windows: n, secs });
      const chunks = out?.chunks ?? [];
      const winEnd = off + len;
      const joined = windowWordsToAbsolute(
        chunks.map((c) => ({ text: c.text ?? "", start: c.timestamp?.[0] ?? null, end: c.timestamp?.[1] ?? null })),
        off,
        winEnd,
        w === n - 1,
        lastEnd,
        allWords.length ? allWords[allWords.length - 1] : null
      );
      lastEnd = joined.lastEnd;
      for (const x of joined.words) allWords.push(x);
    }
    reply({ type: "stage", stage: "transcribe", pct: 0.97, window: n, windows: n });
    reply({ type: "done", words: allWords });
  } catch (err) {
    reply({ type: "error", message: String((err as Error)?.message || err) });
  }
};
