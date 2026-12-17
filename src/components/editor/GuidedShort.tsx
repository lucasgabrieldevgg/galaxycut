// GalaxyCut — primeiro Short guiado (Fase 3): passos pequenos, progresso
// lido do projeto de verdade. Não é tour decorativo: cada passo tem ação.
"use client";

import { Check, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useProject, usePlayback } from "@/lib/editor/store";
import { useSettings } from "@/lib/editor/settings";
import { useSubtitleJob } from "@/lib/editor/subtitles";
import { engine } from "@/lib/editor/playback";
import { currentGuidedStep, guidedProgress, guidedSteps } from "@/lib/editor/guidedShort";
import { defaultTextProps, makeClip } from "@/lib/editor/types";
import { SHORTS_TEMPLATE } from "@/lib/editor/shortsTemplate";
import { useT } from "@/lib/editor/i18n";

export function GuidedShort({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const clips = useProject((s) => s.clips);
  const media = useProject((s) => s.media);
  const steps = guidedSteps(clips, media);
  const current = currentGuidedStep(steps);
  const progress = guidedProgress(steps);

  function addHook() {
    const st = useProject.getState();
    const textTrack = st.tracks.find((tr) => tr.kind === "text");
    if (!textTrack) return;
    st.addClip(
      makeClip({
        kind: "text",
        trackId: textTrack.id,
        start: usePlayback.getState().playhead,
        duration: 2.5,
        inPoint: 0,
        outPoint: 2.5,
        y: SHORTS_TEMPLATE.hookY,
        posLock: true,
        text: {
          ...defaultTextProps(),
          content: "VOCÊ NÃO VAI ACREDITAR",
          font: SHORTS_TEMPLATE.hookFont,
          size: SHORTS_TEMPLATE.hookSize,
          color: SHORTS_TEMPLATE.hookColor,
          strokeColor: SHORTS_TEMPLATE.hookStrokeColor,
          strokeW: SHORTS_TEMPLATE.hookStrokeW,
          bold: true,
          uppercase: true,
        },
      })
    );
    engine.markDirty();
  }

  function finish() {
    useSettings.getState().set({ guidedShortDone: true });
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md border-[#232d3d] bg-[#121722] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-[var(--gc-accent)]" /> {t("gd.title")}
          </DialogTitle>
          <DialogDescription className="sr-only">{t("a11y.guidedDesc")}</DialogDescription>
        </DialogHeader>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-[#1c2430]"
          role="progressbar"
          aria-label={t("gd.title")}
          aria-valuenow={Math.round(progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-[var(--gc-accent)] transition-[width] duration-300"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
        <ol className="flex flex-col gap-1.5">
          {steps.map((step, i) => (
            <li
              key={step.id}
              aria-current={i === current ? "step" : undefined}
              className={`rounded-lg border px-3 py-2.5 ${
                step.done
                  ? "border-[var(--gc-accent-40)] bg-[var(--gc-accent-5)]"
                  : i === current
                    ? "border-[var(--gc-accent)] bg-[#1c2430]"
                    : "border-[#2a3546] opacity-70"
              }`}
            >
              <p className="flex items-center gap-2 text-sm font-medium text-zinc-100">
                {step.done && <Check className="h-4 w-4 text-[var(--gc-accent)]" aria-label={t("gd.done")} />}
                {t(step.titleKey)}
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">{t(step.hintKey)}</p>
              {i === current && step.id === "captions" && (
                <Button
                  size="sm"
                  className="mt-2 bg-[var(--gc-accent)] font-semibold text-black hover:bg-[var(--gc-accent-hover)]"
                  onClick={() => {
                    onClose();
                    useSubtitleJob.getState().setOpen(true);
                  }}
                >
                  {t("gd.openCaptions")}
                </Button>
              )}
              {i === current && step.id === "hook" && (
                <Button
                  size="sm"
                  className="mt-2 bg-[var(--gc-accent)] font-semibold text-black hover:bg-[var(--gc-accent-hover)]"
                  onClick={addHook}
                >
                  {t("gd.addHook")}
                </Button>
              )}
              {i === current && step.id === "export" && (
                <Button
                  size="sm"
                  className="mt-2 bg-[var(--gc-accent)] font-semibold text-black hover:bg-[var(--gc-accent-hover)]"
                  onClick={() => {
                    finish();
                    window.dispatchEvent(new CustomEvent("galaxycut:openexport"));
                  }}
                >
                  {t("gd.openExport")}
                </Button>
              )}
            </li>
          ))}
        </ol>
        <Button variant="outline" onClick={finish} className="border-[#2a3546] bg-transparent text-zinc-300 hover:bg-[#1c2430]">
          {t("gd.finish")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
