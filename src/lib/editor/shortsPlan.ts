// GalaxyCut AI — cérebro puro do "gravei, montou" (MVP).
// Entram palavras com tempos + mídias escolhidas; sai o plano de clipes
// descrito. Sem React, sem store: testável com transcrição de mentira,
// e o mesmo cérebro serve pra outro molde amanhã trocando o template.
import { defaultTextProps, type KaraokeWord, type TextProps } from "./types";
import { groupWords } from "./subtitles";
import { SHORTS_TEMPLATE, coverScale } from "./shortsTemplate";

export interface PlanWord {
  w: string;
  s: number; // segundos absolutos na narração
  e: number;
}

export interface Sentence {
  start: number;
  end: number;
  text: string;
  words: PlanWord[];
}

/**
 * Frases a partir das palavras do Whisper: pontuação fecha, pausa longa
 * fecha, frase curta demais cola na vizinha. Sem pontuação nenhuma
 * (Whisper às vezes entrega assim) as pausas seguram a estrutura.
 */
export function detectSentences(words: PlanWord[]): Sentence[] {
  const clean = words
    .filter((w) => w.w.trim() && w.e > w.s)
    .sort((a, b) => a.s - b.s);
  if (!clean.length) return [];
  const raw: PlanWord[][] = [];
  let cur: PlanWord[] = [];
  for (let i = 0; i < clean.length; i++) {
    const w = clean[i];
    const prev = cur[cur.length - 1];
    if (prev && w.s - prev.e > 0.6 && cur.length >= 2) {
      raw.push(cur);
      cur = [];
    }
    cur.push(w);
    if (/[.!?…]["'”)]?$/.test(w.w.trim())) {
      raw.push(cur);
      cur = [];
    }
  }
  if (cur.length) raw.push(cur);

  // frase curtinha (<0.8s ou 1 palavra) cola na anterior (ou na próxima)
  const merged: PlanWord[][] = [];
  for (const part of raw) {
    const dur = part[part.length - 1].e - part[0].s;
    const last = merged[merged.length - 1];
    if (last && (dur < 0.8 || part.length === 1)) {
      last.push(...part);
    } else {
      merged.push([...part]);
    }
  }
  if (merged.length > 1) {
    const first = merged[0];
    const dur = first[first.length - 1].e - first[0].s;
    if (dur < 0.8 && first.length === 1) {
      merged[1] = [...first, ...merged[1]];
      merged.shift();
    }
  }
  return merged.map((ws) => ({
    start: ws[0].s,
    end: ws[ws.length - 1].e,
    text: ws.map((w) => w.w).join(" "),
    words: ws,
  }));
}

export interface PoseSlot {
  start: number;
  end: number;
  poseIndex: number;
}

/**
 * Distribui poses pelas frases: troca no fim da frase, nunca repete a
 * anterior (com 2+ poses), mínimo de poseMinSec por pose (frase curta
 * mantém), frase longa troca no meio numa pausa natural.
 * Determinístico: mesma entrada = mesmo resultado. `startOffset` varia
 * a pose inicial entre Shorts sem virar loteria.
 */
export function distributePoses(
  sentences: Sentence[],
  poseCount: number,
  totalDuration: number,
  opts?: { startOffset?: number; minSec?: number; maxSec?: number }
): PoseSlot[] {
  if (!poseCount || totalDuration <= 0) return [];
  const minSec = opts?.minSec ?? SHORTS_TEMPLATE.poseMinSec;
  const maxSec = opts?.maxSec ?? SHORTS_TEMPLATE.poseMaxSec;
  const offset = ((opts?.startOffset ?? 0) % poseCount + poseCount) % poseCount;

  // pontos de troca candidatos: fim de cada frase + pausas em frase longa
  const cuts: number[] = [0];
  for (const s of sentences) {
    if (s.end - s.start > maxSec) {
      // troca(s) no meio: maior pausa perto de cada múltiplo de maxSec
      let anchor = s.start;
      while (s.end - anchor > maxSec) {
        const target = anchor + maxSec;
        let best: number | null = null;
        let bestGap = -1;
        for (let i = 1; i < s.words.length; i++) {
          const gapStart = s.words[i - 1].e;
          if (gapStart < anchor + minSec || gapStart > s.end - minSec) continue;
          const gap = s.words[i].s - gapStart;
          const score = gap - Math.abs(gapStart - target) * 0.1;
          if (score > bestGap) {
            bestGap = score;
            best = gapStart;
          }
        }
        if (best === null) break;
        cuts.push(best);
        anchor = best;
      }
    }
    if (s.end > 0 && s.end < totalDuration) cuts.push(s.end);
  }
  cuts.push(totalDuration);
  const sorted = [...new Set(cuts.map((c) => Math.round(c * 1000) / 1000))].sort((a, b) => a - b);

  // funde trechos curtos demais (mantém a pose anterior)
  const bounds: number[] = [0];
  for (let i = 1; i < sorted.length - 1; i++) {
    if (sorted[i] - bounds[bounds.length - 1] >= minSec && totalDuration - sorted[i] >= minSec) {
      bounds.push(sorted[i]);
    }
  }
  bounds.push(totalDuration);

  const slots: PoseSlot[] = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    // rotação determinística sem repetir a anterior (poseCount>=2 garante
    // porque o passo é 1 e o ciclo é maior que 1)
    const poseIndex = (offset + i) % poseCount;
    slots.push({ start: bounds[i], end: bounds[i + 1], poseIndex });
  }
  return slots;
}

export type PlanRole = "background" | "pose" | "voice" | "music" | "caption" | "hook";

export interface PlannedClip {
  role: PlanRole;
  kind: "video" | "image" | "audio" | "text";
  mediaId?: string;
  start: number;
  duration: number;
  inPoint: number;
  outPoint: number;
  x: number;
  y: number;
  scale: number;
  volume: number;
  enhance?: boolean;
  isCaption?: boolean;
  posLock?: boolean;
  text?: TextProps;
}

export interface ShortsPlanInput {
  voiceMediaId: string;
  voiceDuration: number;
  /** palavras absolutas do Whisper (pode vir vazio = sem legenda/gancho) */
  words: PlanWord[];
  background?: { mediaId: string; kind: "video" | "image"; duration: number; width: number; height: number } | null;
  music?: { mediaId: string; duration: number } | null;
  poses: { mediaId: string }[];
  /** estilo da legenda (preset escolhido) */
  captionStyle: Partial<TextProps>;
  poseStartOffset?: number;
  hook?: boolean;
}

export interface ShortsPlan {
  duration: number;
  sentences: Sentence[];
  clips: PlannedClip[];
  warnings: string[];
}

/** Repete uma mídia em ladrilhos até cobrir [0,total] (gameplay/música). */
function tile(
  role: PlanRole,
  kind: PlannedClip["kind"],
  mediaId: string,
  mediaDuration: number,
  total: number,
  extra: Partial<PlannedClip>
): PlannedClip[] {
  const out: PlannedClip[] = [];
  if (mediaDuration <= 0) return out;
  let t = 0;
  while (t < total - 0.001) {
    const dur = Math.min(mediaDuration, total - t);
    out.push({
      role,
      kind,
      mediaId,
      start: t,
      duration: dur,
      inPoint: 0,
      outPoint: dur,
      x: 0,
      y: 0,
      scale: 1,
      volume: 1,
      ...extra,
    });
    t += dur;
  }
  return out;
}

/**
 * Plano completo do Short: fundo cobrindo tudo, música 0.7 corte seco,
 * voz com melhoria, poses por frase, legenda karaokê 1–2 palavras a 43%,
 * gancho palavra a palavra na primeira frase. Nada passa da narração.
 */
export function planShort(input: ShortsPlanInput): ShortsPlan {
  const T = SHORTS_TEMPLATE;
  const total = Math.max(0.1, input.voiceDuration);
  const warnings: string[] = [];
  const sentences = detectSentences(input.words);
  if (!input.words.length) warnings.push("sem-transcricao");
  if (!input.background) warnings.push("sem-fundo");
  if (!input.music) warnings.push("sem-musica");
  if (!input.poses.length) warnings.push("sem-poses");

  const clips: PlannedClip[] = [];

  if (input.background) {
    const bg = input.background;
    const scale = coverScale(bg.width, bg.height, T.width, T.height);
    if (bg.kind === "image" || bg.duration >= total) {
      clips.push({
        role: "background", kind: bg.kind, mediaId: bg.mediaId,
        start: 0, duration: total, inPoint: 0,
        outPoint: bg.kind === "image" ? total : total,
        x: 0, y: 0, scale, volume: 0,
      });
    } else {
      clips.push(...tile("background", "video", bg.mediaId, bg.duration, total, { scale, volume: 0 }));
    }
  }

  if (input.music) {
    clips.push(
      ...tile("music", "audio", input.music.mediaId, input.music.duration, total, {
        volume: T.musicVolume,
      })
    );
  }

  clips.push({
    role: "voice", kind: "audio", mediaId: input.voiceMediaId,
    start: 0, duration: total, inPoint: 0, outPoint: total,
    x: 0, y: 0, scale: 1, volume: 1, enhance: T.voiceEnhance,
  });

  for (const slot of distributePoses(sentences, input.poses.length, total, {
    startOffset: input.poseStartOffset,
  })) {
    clips.push({
      role: "pose", kind: "image", mediaId: input.poses[slot.poseIndex].mediaId,
      start: slot.start, duration: slot.end - slot.start,
      inPoint: 0, outPoint: slot.end - slot.start,
      x: T.poseX, y: T.poseY, scale: T.poseScale, volume: 1,
    });
  }

  const hookEnd = input.hook === false || !sentences.length ? 0 : sentences[0].end;
  const captionSegments = groupWords(
    input.words.map((w) => ({ w: w.w, s: w.s, e: w.e })),
    T.captionMaxWords
  );
  for (const seg of captionSegments) {
    if (T.suppressCaptionsDuringHook && seg.start < hookEnd) continue;
    const start = Math.max(0, Math.min(seg.start, total - 0.05));
    const end = Math.max(start + 0.1, Math.min(seg.end, total));
    clips.push({
      role: "caption", kind: "text",
      start, duration: end - start, inPoint: 0, outPoint: end - start,
      x: T.captionX, y: T.captionY, scale: 1, volume: 1,
      isCaption: true, posLock: true,
      text: {
        ...defaultTextProps(),
        ...input.captionStyle,
        content: input.captionStyle.uppercase ? seg.text.toUpperCase() : seg.text,
        words: seg.words as KaraokeWord[] | undefined,
      },
    });
  }

  if (input.hook !== false && sentences.length) {
    for (const w of sentences[0].words) {
      const start = Math.max(0, Math.min(w.s, total - 0.05));
      const end = Math.max(start + 0.12, Math.min(w.e, total));
      clips.push({
        role: "hook", kind: "text",
        start, duration: end - start, inPoint: 0, outPoint: end - start,
        x: 0, y: T.hookY, scale: 1, volume: 1, posLock: true,
        text: {
          ...defaultTextProps(),
          content: w.w.replace(/[.!?…]+$/, "").toUpperCase(),
          font: T.hookFont,
          size: T.hookSize,
          color: T.hookColor,
          strokeColor: T.hookStrokeColor,
          strokeW: T.hookStrokeW,
          bold: true,
          highlight: false,
          uppercase: true,
        },
      });
    }
  }

  // invariante do plano: nada antes de 0, nada depois da narração
  for (const c of clips) {
    c.start = Math.max(0, c.start);
    c.duration = Math.max(0.05, Math.min(c.duration, total - c.start));
  }
  clips.sort((a, b) => a.start - b.start || a.role.localeCompare(b.role));
  return { duration: total, sentences, clips, warnings };
}
