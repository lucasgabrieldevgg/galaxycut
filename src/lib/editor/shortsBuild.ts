// GalaxyCut AI — transforma o plano (shortsPlan) em timeline de verdade.
// Um único pushHistory: um Ctrl+Z desfaz a montagem inteira.
// Remontar substitui só os clipes marcados "shorts-auto" — o que o dono
// ajustou na mão (sem a marca ou com outra) nunca é apagado.
"use client";

import { useProject } from "./store";
import { makeClip, type Clip, type Track } from "./types";
import type { PlannedClip, ShortsPlan } from "./shortsPlan";
import { SHORTS_TEMPLATE } from "./shortsTemplate";

export const SHORTS_AUTO_TAG = "shorts-auto";

/** faixa de cada papel do plano (ids padrão, com fallback por tipo/ordem) */
export function trackForRole(tracks: Track[], role: PlannedClip["role"]): string | null {
  const byId = (id: string) => tracks.find((t) => t.id === id)?.id ?? null;
  const videos = tracks.filter((t) => t.kind === "video");
  const audios = tracks.filter((t) => t.kind === "audio");
  switch (role) {
    case "background":
      return byId("V1") ?? videos[videos.length - 1]?.id ?? null;
    case "pose":
      return byId("V2") ?? videos[Math.max(0, videos.length - 2)]?.id ?? videos[0]?.id ?? null;
    case "caption":
    case "hook":
      return byId("T-texto") ?? tracks.find((t) => t.kind === "text")?.id ?? null;
    case "music":
      return byId("A2") ?? audios[Math.max(0, audios.length - 2)]?.id ?? audios[0]?.id ?? null;
    case "voice":
      return byId("A1") ?? audios[audios.length - 1]?.id ?? null;
  }
}

export function plannedToClip(p: PlannedClip, trackId: string): Clip {
  return makeClip({
    kind: p.kind,
    mediaId: p.mediaId,
    trackId,
    start: p.start,
    duration: p.duration,
    inPoint: p.inPoint,
    outPoint: p.outPoint,
    x: p.x,
    y: p.y,
    scale: p.scale,
    volume: p.volume,
    muted: p.role === "background",
    enhance: !!p.enhance,
    isCaption: !!p.isCaption,
    posLock: !!p.posLock,
    text: p.text,
    tag: SHORTS_AUTO_TAG,
  });
}

export interface ApplyPlanResult {
  added: number;
  removedAuto: number;
  skipped: number;
}

/**
 * Aplica o plano no projeto aberto: garante 1080×1920, remove a montagem
 * automática anterior e adiciona tudo de uma vez (1 undo).
 */
export function applyShortsPlan(plan: ShortsPlan): ApplyPlanResult {
  const st = useProject.getState();
  st.pushHistory();
  const removedAuto = st.clips.filter((c) => c.tag === SHORTS_AUTO_TAG).length;
  if (removedAuto) {
    useProject.setState({ clips: st.clips.filter((c) => c.tag !== SHORTS_AUTO_TAG) });
  }
  const tracks = useProject.getState().tracks;
  let added = 0;
  let skipped = 0;
  const newClips: Clip[] = [];
  for (const p of plan.clips) {
    const trackId = trackForRole(tracks, p.role);
    if (!trackId) {
      skipped++;
      continue;
    }
    newClips.push(plannedToClip(p, trackId));
    added++;
  }
  useProject.setState((s) => ({
    project: {
      ...s.project,
      width: SHORTS_TEMPLATE.width,
      height: SHORTS_TEMPLATE.height,
      fps: SHORTS_TEMPLATE.fps,
    },
    clips: [...s.clips, ...newClips],
    selectedId: null,
    selectedIds: [],
  }));
  return { added, removedAuto, skipped };
}
