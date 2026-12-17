// GalaxyCut — TTS pt-BR local (Piper): texto vira clipe de voz exportável.
"use client";

import { useState } from "react";
import { AudioLines, Loader2, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useProject, usePlayback } from "@/lib/editor/store";
import { registry } from "@/lib/editor/media";
import { engine } from "@/lib/editor/playback";
import { makeClip } from "@/lib/editor/types";
import { trackForRole } from "@/lib/editor/shortsBuild";
import { TTS_VOICES, previewWithSystemVoice, synthesizeTts } from "@/lib/editor/tts";
import { useT } from "@/lib/editor/i18n";

export function TtsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const [text, setText] = useState("");
  const [voiceId, setVoiceId] = useState(TTS_VOICES[0].id);
  const [busy, setBusy] = useState<string | null>(null);

  async function generate() {
    if (!text.trim() || busy) return;
    setBusy(t("tts.synth", { pct: 0 }));
    try {
      const blob = await synthesizeTts(text, voiceId, (p) => {
        setBusy(
          p.stage === "download"
            ? t("tts.downloading", { pct: Math.round(p.pct * 100) })
            : t("tts.synth", { pct: Math.round(p.pct * 100) })
        );
      });
      const meta = await registry.importFile(blob, `voz-tts-${Date.now()}.wav`);
      const st = useProject.getState();
      st.addMedia(meta);
      const trackId = trackForRole(st.tracks, "voice");
      if (trackId) {
        const at = usePlayback.getState().playhead;
        st.addClip(
          makeClip({
            kind: "audio",
            mediaId: meta.id,
            trackId,
            start: at,
            duration: Math.max(0.1, meta.duration),
            inPoint: 0,
            outPoint: Math.max(0.1, meta.duration),
            enhance: true,
          })
        );
      }
      engine.markDirty();
      toast.success(t("tts.done"));
      onClose();
    } catch (e) {
      toast.error(t("tts.fail"), { description: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-w-lg border-[#232d3d] bg-[#121722] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <AudioLines className="h-4 w-4 text-[var(--gc-accent)]" /> {t("tts.title")}
          </DialogTitle>
          <DialogDescription className="sr-only">{t("tts.hint")}</DialogDescription>
        </DialogHeader>
        <p className="text-xs text-zinc-400">{t("tts.hint")}</p>
        <textarea
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("tts.textPh")}
          aria-label={t("tts.textPh")}
          rows={5}
          className="w-full rounded-lg border border-[#2a3546] bg-[#0c1017] px-3 py-2 text-sm text-zinc-100 outline-none focus:border-[var(--gc-accent)]"
        />
        <div className="flex flex-col gap-1.5" role="radiogroup" aria-label={t("tts.title")}>
          {TTS_VOICES.map((v) => (
            <label
              key={v.id}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                voiceId === v.id ? "border-[var(--gc-accent)] bg-[var(--gc-accent-5)]" : "border-[#2a3546]"
              }`}
            >
              <input
                type="radio"
                name="tts-voice"
                checked={voiceId === v.id}
                onChange={() => setVoiceId(v.id)}
                className="h-4 w-4 accent-[var(--gc-accent)]"
              />
              {t(v.nameKey)}
            </label>
          ))}
        </div>
        <Button
          onClick={() => void generate()}
          disabled={!text.trim() || !!busy}
          className="gap-1.5 bg-[var(--gc-accent)] font-semibold text-black hover:bg-[var(--gc-accent-hover)]"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <AudioLines className="h-4 w-4" />}
          {busy ?? t("tts.generate")}
        </Button>
        <div className="rounded-lg border border-[#2a3546] px-3 py-2">
          <button
            type="button"
            disabled={!text.trim()}
            onClick={() => previewWithSystemVoice(text)}
            className="flex items-center gap-1.5 text-xs font-medium text-zinc-200 disabled:opacity-50"
          >
            <Volume2 className="h-3.5 w-3.5" /> {t("tts.previewSystem")}
          </button>
          <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">{t("tts.previewWarn")}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
