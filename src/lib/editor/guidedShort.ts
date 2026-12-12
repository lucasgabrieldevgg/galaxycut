// GalaxyCut — primeiro Short guiado: passos pequenos, progresso lido do
// estado real do projeto (não de clique em "próximo" fingindo que fez).
import type { Clip, MediaMeta } from "./types";

export type GuidedStepId = "media" | "timeline" | "captions" | "hook" | "export";

export interface GuidedStep {
  id: GuidedStepId;
  titleKey: string;
  hintKey: string;
  done: boolean;
}

export function guidedSteps(clips: Clip[], media: MediaMeta[]): GuidedStep[] {
  const hasMedia = media.some((m) => !m.missing);
  const hasClip = clips.some((c) => c.kind === "video" || c.kind === "image" || c.kind === "audio");
  const hasCaption = clips.some((c) => c.isCaption);
  const hasHook = clips.some(
    (c) => c.kind === "text" && !c.isCaption && (c.text?.content?.trim().length ?? 0) > 0
  );
  return [
    { id: "media", titleKey: "gd.stepMedia", hintKey: "gd.stepMediaHint", done: hasMedia },
    { id: "timeline", titleKey: "gd.stepTimeline", hintKey: "gd.stepTimelineHint", done: hasClip },
    { id: "captions", titleKey: "gd.stepCaptions", hintKey: "gd.stepCaptionsHint", done: hasCaption },
    { id: "hook", titleKey: "gd.stepHook", hintKey: "gd.stepHookHint", done: hasHook },
    // exportar é a ação final: "pronto" quando o resto está de pé
    { id: "export", titleKey: "gd.stepExport", hintKey: "gd.stepExportHint", done: false },
  ];
}

/** índice do passo atual (primeiro não-feito); -1 = tudo feito menos exportar */
export function currentGuidedStep(steps: GuidedStep[]): number {
  const i = steps.findIndex((s) => !s.done);
  return i;
}

export function guidedProgress(steps: GuidedStep[]): number {
  const doable = steps.filter((s) => s.id !== "export");
  if (!doable.length) return 0;
  return doable.filter((s) => s.done).length / doable.length;
}
