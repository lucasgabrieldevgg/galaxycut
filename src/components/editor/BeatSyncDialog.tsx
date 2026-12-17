// GalaxyCut — beat sync: acha a batida da música e encosta os cortes.
"use client";

import { useMemo, useState } from "react";
import { Drum, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useProject } from "@/lib/editor/store";
import { registry } from "@/lib/editor/media";
import { engine } from "@/lib/editor/playback";
import { decodeAudioOf } from "@/lib/editor/wav";
import { detectBeats, detectBeatsFromEnvelope, onsetFromPeaks, snapStartsToBeats, type BeatGrid } from "@/lib/editor/beat";
import { useT } from "@/lib/editor/i18n";

export function BeatSyncDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const clips = useProject((s) => s.clips);
  const media = useProject((s) => s.media);
  const [musicClipId, setMusicClipId] = useState<string>("");
  const [grid, setGrid] = useState<BeatGrid | null>(null);
  const [busy, setBusy] = useState(false);

  const musicClips = useMemo(
    () =>
      clips.filter(
        (c) => (c.kind === "audio" || c.kind === "video") && c.mediaId && !c.muted
      ),
    [clips]
  );
  const selected = musicClips.find((c) => c.id === musicClipId) ?? musicClips[0];

  async function analyze() {
    if (!selected?.mediaId || busy) return;
    setBusy(true);
    setGrid(null);
    try {
      const meta = media.find((m) => m.id === selected.mediaId);
      let found: BeatGrid | null = null;
      const blob = registry.getBlob(selected.mediaId);
      if (blob) {
        // decodifica de verdade (picos são resumo; PCM acha a fase melhor)
        const buf = await decodeAudioOf(blob, meta?.duration ?? selected.duration);
        const ch = buf.getChannelData(0);
        // trecho do clipe na fonte, limitado a 90s (notebook fraco)
        const sr = buf.sampleRate;
        const from = Math.floor(selected.inPoint * sr);
        const to = Math.min(ch.length, from + Math.floor(Math.min(90, selected.duration * selected.speed) * sr));
        found = detectBeats(ch.subarray(from, to), sr);
      }
      if (!found && meta?.peaks?.length) {
        found = detectBeatsFromEnvelope(onsetFromPeaks(meta.peaks, meta.duration), meta.duration);
      }
      if (!found) {
        toast.info(t("beat.notFound"));
        return;
      }
      // batidas da fonte → tempo da timeline (start + offset/speed)
      const beats = found.beats
        .map((b) => selected.start + b / (selected.speed || 1))
        .filter((b) => b >= selected.start && b <= selected.start + selected.duration + 0.001);
      setGrid({ ...found, beats });
    } catch (e) {
      toast.error(t("beat.notFound"), { description: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  }

  function apply() {
    if (!grid || !selected) return;
    const st = useProject.getState();
    // encosta clipes visuais/texto (a música é a régua, não se mexe)
    const targets = st.clips.filter(
      (c) => c.id !== selected.id && (c.kind === "video" || c.kind === "image" || c.kind === "text")
    );
    const moves = snapStartsToBeats(targets, grid.beats);
    if (!moves.length) {
      toast.info(t("beat.noneMoved"));
      return;
    }
    st.pushHistory();
    st.moveClipsLive(moves.map((m) => ({ id: m.clipId, start: m.to })));
    engine.markDirty();
    toast.success(t("beat.applied", { n: moves.length }));
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md border-[#232d3d] bg-[#121722] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Drum className="h-4 w-4 text-[var(--gc-accent)]" /> {t("beat.title")}
          </DialogTitle>
          <DialogDescription className="sr-only">{t("beat.hint")}</DialogDescription>
        </DialogHeader>
        <p className="text-xs text-zinc-400">{t("beat.hint")}</p>
        {musicClips.length === 0 ? (
          <p className="text-sm text-zinc-300">{t("beat.noMusic")}</p>
        ) : (
          <>
            <label htmlFor="beat-music" className="flex flex-col gap-1 text-xs text-zinc-400">
              {t("beat.pickMusic")}
              <select
                id="beat-music"
                value={selected?.id ?? ""}
                onChange={(e) => {
                  setMusicClipId(e.target.value);
                  setGrid(null);
                }}
                className="h-10 rounded-lg border border-[#2a3546] bg-[#0c1017] px-2 text-sm text-zinc-100"
              >
                {musicClips.map((c) => (
                  <option key={c.id} value={c.id}>
                    {media.find((m) => m.id === c.mediaId)?.name ?? c.kind} · {c.start.toFixed(1)}s
                  </option>
                ))}
              </select>
            </label>
            {grid && (
              <p className="text-sm font-medium text-[var(--gc-accent)]">
                {t("beat.found", { bpm: grid.bpm, n: grid.beats.length })}
              </p>
            )}
            <div className="flex gap-2">
              <Button
                onClick={() => void analyze()}
                disabled={busy}
                variant="outline"
                className="flex-1 gap-1.5 border-[#2a3546] bg-transparent text-zinc-200 hover:bg-[#1c2430]"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {t("beat.analyze")}
              </Button>
              <Button
                onClick={apply}
                disabled={!grid}
                className="flex-1 bg-[var(--gc-accent)] font-semibold text-black hover:bg-[var(--gc-accent-hover)]"
              >
                {t("beat.apply")}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
