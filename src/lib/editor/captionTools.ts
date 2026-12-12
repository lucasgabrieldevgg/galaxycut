// GalaxyCut — ferramentas de legenda (Fase 3): busca/substituição e VTT.
// O SRT já existia (exporter.buildSrt); aqui entram o .vtt e a correção
// em massa ("Call of Duty" ouvido errado em 12 legendas = 1 substituição).
import { clipEnd, fmtSrtTime, type Clip, type KaraokeWord } from "./types";
import { foldText } from "./commands";
import { estimateWords } from "./subtitles";

export interface CaptionHit {
  clipId: string;
  start: number;
  text: string;
  /** trechos [ini, fim) que casaram dentro do texto */
  ranges: [number, number][];
}

function captionClips(clips: Clip[]): Clip[] {
  return clips
    .filter((c) => c.kind === "text" && c.text && c.isCaption)
    .sort((a, b) => a.start - b.start);
}

/**
 * Busca nas legendas sem acento/caixa. Os ranges são no texto ORIGINAL:
 * foldText preserva comprimento? Não sempre (acentos compostos) — por
 * isso o casamento é feito palavra a palavra sobre o texto dobrado de
 * cada palavra, mantendo os índices reais.
 */
export function searchCaptions(clips: Clip[], query: string): CaptionHit[] {
  const q = foldText(query);
  if (!q) return [];
  const hits: CaptionHit[] = [];
  for (const c of captionClips(clips)) {
    const text = c.text!.content || "";
    const ranges: [number, number][] = [];
    // dobra caractere a caractere mantendo 1:1 quando possível
    let folded = "";
    for (const ch of text) {
      const f = foldText(ch);
      folded += f.length === 1 ? f : ch.toLowerCase();
    }
    let from = 0;
    for (;;) {
      const idx = folded.indexOf(q, from);
      if (idx < 0) break;
      ranges.push([idx, idx + q.length]);
      from = idx + Math.max(1, q.length);
    }
    if (ranges.length) hits.push({ clipId: c.id, start: c.start, text, ranges });
  }
  return hits;
}

/**
 * Substitui em todas as legendas (sem acento/caixa no casamento, texto
 * novo entra como digitado). Devolve os patches por clipe — quem chama
 * aplica com UM pushHistory. Karaokê: se a contagem de palavras muda,
 * os tempos são reestimados no mesmo intervalo (nunca palavra órfã).
 */
export function replaceInCaptions(
  clips: Clip[],
  query: string,
  replacement: string
): { clipId: string; content: string; words?: KaraokeWord[] }[] {
  const hits = searchCaptions(clips, query);
  const byId = new Map(clips.map((c) => [c.id, c]));
  const out: { clipId: string; content: string; words?: KaraokeWord[] }[] = [];
  for (const hit of hits) {
    const clip = byId.get(hit.clipId)!;
    let content = "";
    let cursor = 0;
    for (const [a, b] of hit.ranges) {
      content += hit.text.slice(cursor, a) + replacement;
      cursor = b;
    }
    content += hit.text.slice(cursor);
    content = content.replace(/\s+/g, " ").trim();
    if (!content || content === hit.text) continue;
    const oldWords = clip.text!.words;
    let words = oldWords;
    if (oldWords?.length) {
      const newCount = content.split(/\s+/).filter(Boolean).length;
      if (newCount !== oldWords.length) {
        words = estimateWords(content, 0, clip.duration);
      } else {
        // mesma contagem: mantém tempos, troca o texto palavra a palavra
        const parts = content.split(/\s+/).filter(Boolean);
        words = oldWords.map((w, i) => ({ ...w, w: parts[i] ?? w.w }));
      }
    }
    out.push({ clipId: hit.clipId, content, words });
  }
  return out;
}

/** WebVTT a partir dos clipes de legenda (mesmas regras do SRT: só
 *  legenda, sem tags, sobreposição clampada na próxima). */
export function buildVtt(clips: Clip[]): string {
  const caps = captionClips(clips);
  const blocks: string[] = ["WEBVTT\n"];
  for (let i = 0; i < caps.length; i++) {
    const c = caps[i];
    const content = (c.text!.content || "").replace(/<[^>]+>/g, "").trim();
    if (!content) continue;
    const nextStart = caps[i + 1]?.start ?? Infinity;
    const end = Math.max(c.start + 0.1, Math.min(clipEnd(c), nextStart, 36000));
    const tc = (t: number) => fmtSrtTime(t).replace(",", ".");
    blocks.push(`${tc(c.start)} --> ${tc(end)}\n${content}\n`);
  }
  return blocks.length > 1 ? blocks.join("\n") : "";
}
