// GalaxyCut — templates/presets de Shorts (Fase 4).
"use client";

import { useState } from "react";
import { LayoutTemplate, Check } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useProject, usePlayback } from "@/lib/editor/store";
import { useSettings } from "@/lib/editor/settings";
import { engine } from "@/lib/editor/playback";
import { SHORTS_PRESETS, type ShortsPreset } from "@/lib/editor/shortsPresets";
import { SHORTS_TEMPLATE } from "@/lib/editor/shortsTemplate";
import { defaultTextProps, makeClip } from "@/lib/editor/types";
import { useT } from "@/lib/editor/i18n";

export function TemplatesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const [withHook, setWithHook] = useState(true);

  function apply(preset: ShortsPreset) {
    const st = useProject.getState();
    st.setProject({
      width: preset.project.width,
      height: preset.project.height,
      fps: preset.project.fps,
    });
    useSettings.getState().set({
      captionPreset: preset.captionPresetId,
      captionMaxWords: preset.captionMaxWords,
      captionPos: preset.captionPos,
    });
    if (withHook && preset.hookText) {
      const textTrack = st.tracks.find((tr) => tr.kind === "text");
      if (textTrack) {
        const at = usePlayback.getState().playhead;
        st.addClip(
          makeClip({
            kind: "text",
            trackId: textTrack.id,
            start: at,
            duration: 2.5,
            inPoint: 0,
            outPoint: 2.5,
            y: SHORTS_TEMPLATE.hookY,
            posLock: true,
            text: {
              ...defaultTextProps(),
              content: preset.hookText,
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
      }
    }
    engine.markDirty();
    toast.success(t("tpl.applied", { name: t(preset.nameKey) }));
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg border-[#232d3d] bg-[#121722] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <LayoutTemplate className="h-4 w-4 text-[var(--gc-accent)]" /> {t("tpl.title")}
          </DialogTitle>
          <DialogDescription className="sr-only">{t("tpl.hint")}</DialogDescription>
        </DialogHeader>
        <p className="text-xs text-zinc-400">{t("tpl.hint")}</p>
        <div className="flex flex-col gap-1.5">
          {SHORTS_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => apply(p)}
              className="flex items-center gap-3 rounded-lg border border-[#2a3546] px-3 py-2.5 text-left transition-colors hover:border-[var(--gc-accent-50)] hover:bg-[#1c2430]"
            >
              <span
                aria-hidden
                className="flex shrink-0 items-center justify-center rounded border border-[#3a4759] bg-[#0c1017] text-[9px] text-zinc-400"
                style={{
                  width: p.project.width >= p.project.height ? 36 : 22,
                  height: p.project.width >= p.project.height ? 22 : 36,
                }}
              >
                {p.project.width}×{p.project.height}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-zinc-100">{t(p.nameKey)}</span>
                <span className="block truncate text-xs text-zinc-400">{t(p.descKey)}</span>
              </span>
              <span className="shrink-0 text-xs font-medium text-[var(--gc-accent)]">{t("tpl.apply")}</span>
            </button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
          <input
            type="checkbox"
            checked={withHook}
            onChange={(e) => setWithHook(e.target.checked)}
            className="h-4 w-4 accent-[var(--gc-accent)]"
          />
          {t("tpl.withHook")}
          {withHook && <Check className="h-3.5 w-3.5 text-[var(--gc-accent)]" aria-hidden />}
        </label>
      </DialogContent>
    </Dialog>
  );
}
