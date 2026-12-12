// GalaxyCut — beat sync: acha a batida da música e encosta os cortes nela.
// Detecção clássica e leve (PC fraco): envelope de onset por energia em
// janelas de 10ms + autocorrelação pra achar o período (60–180 BPM) +
// fase que maximiza energia nos tempos. Sem modelo, sem download.

export interface BeatGrid {
  bpm: number;
  /** tempos das batidas em segundos (na mídia/timeline analisada) */
  beats: number[];
  /** confiança 0..1 (força da autocorrelação) */
  confidence: number;
}

const HOP_SEC = 0.01;

/** Envelope de onset: quanto a energia SOBE a cada 10ms (ataque = batida). */
export function onsetEnvelope(pcm: Float32Array, sampleRate: number): Float32Array {
  const hop = Math.max(1, Math.round(sampleRate * HOP_SEC));
  const frames = Math.floor(pcm.length / hop);
  const env = new Float32Array(frames);
  let prev = 0;
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    const base = f * hop;
    for (let i = 0; i < hop; i += 2) {
      const v = pcm[base + i] ?? 0;
      sum += v * v;
    }
    const energy = Math.sqrt(sum / (hop / 2));
    env[f] = Math.max(0, energy - prev);
    prev = energy;
  }
  return env;
}

/** Mesmo envelope a partir dos picos já calculados da mídia (0..1). */
export function onsetFromPeaks(peaks: number[], duration: number): Float32Array {
  if (!peaks.length || duration <= 0) return new Float32Array(0);
  const frames = Math.max(1, Math.round(duration / HOP_SEC));
  const env = new Float32Array(frames);
  let prev = 0;
  for (let f = 0; f < frames; f++) {
    const idx = Math.min(peaks.length - 1, Math.floor((f / frames) * peaks.length));
    const v = peaks[idx] ?? 0;
    env[f] = Math.max(0, v - prev);
    prev = v;
  }
  return env;
}

export function detectBeatsFromEnvelope(env: Float32Array, duration: number): BeatGrid | null {
  if (env.length < 200 || duration < 2) return null;
  // normaliza e tira a média (autocorrelação limpa)
  let mean = 0;
  for (const v of env) mean += v;
  mean /= env.length;
  const x = new Float32Array(env.length);
  let energy = 0;
  for (let i = 0; i < env.length; i++) {
    x[i] = env[i] - mean;
    energy += x[i] * x[i];
  }
  if (energy <= 0) return null;

  const minLag = Math.round(60 / 180 / HOP_SEC); // 180 BPM
  const maxLag = Math.min(Math.round(60 / 60 / HOP_SEC), Math.floor(env.length / 2)); // 60 BPM
  let bestLag = 0;
  let bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i + lag < x.length; i++) s += x[i] * x[i + lag];
    // leve preferência por ~120 BPM (oitavas: 60 e 240 são o mesmo pulso)
    const bpm = 60 / (lag * HOP_SEC);
    const prior = 1 - Math.abs(Math.log2(bpm / 120)) * 0.08;
    const score = (s / energy) * prior;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }
  if (!bestLag || bestScore < 0.05) return null;
  const period = bestLag * HOP_SEC;
  const bpm = 60 / period;

  // fase: deslocamento que maximiza onset em cima das batidas
  let bestPhase = 0;
  let bestPhaseScore = -Infinity;
  for (let phase = 0; phase < bestLag; phase++) {
    let s = 0;
    for (let t = phase; t < env.length; t += bestLag) s += env[t];
    if (s > bestPhaseScore) {
      bestPhaseScore = s;
      bestPhase = phase;
    }
  }
  const beats: number[] = [];
  for (let t = bestPhase * HOP_SEC; t <= duration; t += period) {
    beats.push(Math.round(t * 1000) / 1000);
  }
  return { bpm: Math.round(bpm * 10) / 10, beats, confidence: Math.min(1, bestScore) };
}

export function detectBeats(pcm: Float32Array, sampleRate: number): BeatGrid | null {
  return detectBeatsFromEnvelope(onsetEnvelope(pcm, sampleRate), pcm.length / sampleRate);
}

export interface SnapMove {
  clipId: string;
  from: number;
  to: number;
}

/**
 * Encosta o INÍCIO de cada clipe na batida mais perto (dentro do limite),
 * sem criar sobreposição com o vizinho anterior da mesma faixa e sem
 * sair de [0, ...]. Clipe que já está na batida não se mexe.
 */
export function snapStartsToBeats(
  clips: { id: string; trackId: string; start: number; duration: number }[],
  beats: number[],
  maxShift = 0.35
): SnapMove[] {
  if (!beats.length) return [];
  const moves: SnapMove[] = [];
  const byTrack = new Map<string, typeof clips>();
  for (const c of clips) {
    const arr = byTrack.get(c.trackId) ?? [];
    arr.push(c);
    byTrack.set(c.trackId, arr);
  }
  for (const arr of byTrack.values()) {
    const sorted = [...arr].sort((a, b) => a.start - b.start);
    let prevEnd = 0;
    for (const c of sorted) {
      let best: number | null = null;
      let bestDist = maxShift;
      for (const b of beats) {
        const d = Math.abs(b - c.start);
        if (d < bestDist) {
          bestDist = d;
          best = b;
        }
      }
      const to = best !== null && best >= prevEnd - 0.001 && bestDist > 0.01 ? best : c.start;
      if (to !== c.start) moves.push({ clipId: c.id, from: c.start, to });
      prevEnd = Math.max(prevEnd, to + c.duration);
    }
  }
  return moves;
}
