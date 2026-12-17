// GalaxyCut AI — assistente "gravei, montou" (MVP).
// Coleta escolhas (narração, fundo, kit), chama o Whisper local, monta
// pelo plano puro e deixa tudo editável na timeline. Sem foto automática,
// sem TTS e sem publicação nesta fatia (plano Fase 1).
"use client";

import { useMemo, useRef, useState } from "react";
import { Loader2, Sparkles, Upload } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useProject } from "@/lib/editor/store";
import { useSettings } from "@/lib/editor/settings";
import { registry } from "@/lib/editor/media";
import { engine } from "@/lib/editor/playback";
import { cancelTranscription, transcribe } from "@/lib/editor/subtitles";
import { planShort, type PlanWord } from "@/lib/editor/shortsPlan";
import { applyShortsPlan } from "@/lib/editor/shortsBuild";
import { CAPTION_PRESETS, type MediaMeta } from "@/lib/editor/types";
import { useT } from "@/lib/editor/i18n";

export function ShortsWizardDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const media = useProject((s) => s.media);
  const kit = useSettings((s) => s.shortsKit);
  const [voiceId, setVoiceId] = useState<string>("");
  const [bgId, setBgId] = useState<string>(kit.backgroundId ?? "");
  const [musicId, setMusicId] = useState<string>(kit.musicId ?? "");
  const [poseIds, setPoseIds] = useState<string[]>(kit.poseIds ?? []);
  const [hook, setHook] = useState(true);
  const [presetId, setPresetId] = useState(useSettings.getState().captionPreset);
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importTarget = useRef<"voice" | "bg" | "music" | "poses">("voice");

  const audios = useMemo(() => media.filter((m) => m.kind === "audio" && !m.missing), [media]);
  const visuals = useMemo(
    () => media.filter((m) => (m.kind === "video" || m.kind === "image") && !m.missing),
    [media]
  );
  const images = useMemo(() => media.filter((m) => m.kind === "image" && !m.missing), [media]);
  const byId = (id: string) => media.find((m) => m.id === id);

  async function importFiles(files: FileList | null) {
    if (!files?.length) return;
    const st = useProject.getState();
    for (const f of Array.from(files)) {
      try {
        const meta = await registry.importFile(f);
        st.addMedia(meta);
        if (importTarget.current === "voice") setVoiceId(meta.id);
        else if (importTarget.current === "bg") setBgId(meta.id);
        else if (importTarget.current === "music") setMusicId(meta.id);
        else setPoseIds((prev) => [...new Set([...prev, meta.id])]);
      } catch (e) {
        toast.error(t("wz.fail"), { description: String((e as Error)?.message ?? e) });
      }
    }
  }

  function pickImport(target: typeof importTarget.current) {
    importTarget.current = target;
    fileRef.current?.click();
  }

  async function build() {
    const voice = byId(voiceId);
    if (!voice) {
      toast.info(t("wz.needVoice"));
      return;
    }
    setBusy(t("wz.transcribing", { pct: 0 }));
    try {
      const model = useSettings.getState().whisperModel;
      const segments = await transcribe(voice.id, "pt", (p) => {
        setBusy(t("wz.transcribing", { pct: Math.round(p.pct * 100) }));
      }, model, 4).catch((e) => {
        if (String((e as Error)?.message ?? e).includes("cancel")) throw e;
        return [];
      });
      const words: PlanWord[] = [];
      for (const seg of segments) {
        if (seg.words?.length) {
          for (const w of seg.words) words.push({ w: w.w, s: seg.start + w.s, e: seg.start + w.e });
        } else {
          // sem tempo por palavra: estima dentro do segmento
          const parts = seg.text.split(/\s+/).filter(Boolean);
          const dur = Math.max(0.1, seg.end - seg.start);
          parts.forEach((w, i) =>
            words.push({ w, s: seg.start + (dur * i) / parts.length, e: seg.start + (dur * (i + 1)) / parts.length })
          );
        }
      }
      const bg = byId(bgId);
      const music = byId(musicId);
      const poses = poseIds.map(byId).filter((m): m is MediaMeta => !!m);
      const preset = CAPTION_PRESETS.find((p) => p.id === presetId) ?? CAPTION_PRESETS[0];
      const plan = planShort({
        voiceMediaId: voice.id,
        voiceDuration: voice.duration,
        words,
        background: bg
          ? { mediaId: bg.id, kind: bg.kind === "image" ? "image" : "video", duration: bg.duration, width: bg.width, height: bg.height }
          : null,
        music: music ? { mediaId: music.id, duration: music.duration } : null,
        poses: poses.map((p) => ({ mediaId: p.id })),
        captionStyle: preset.props,
        hook,
      });
      const res = applyShortsPlan(plan);
      useSettings.getState().set({
        shortsKit: { musicId: musicId || null, poseIds, backgroundId: bgId || null },
        captionPreset: presetId,
      });
      engine.seek(0);
      engine.markDirty();
      if (!words.length) toast.warning(t("wz.noWords"));
      toast.success(t("wz.done"), { description: t("wz.doneDesc", { n: res.added }) });
      onClose();
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (!msg.includes("cancel")) toast.error(t("wz.fail"), { description: msg });
    } finally {
      setBusy(null);
    }
  }

  const selectCls =
    "h-10 w-full rounded-lg border border-[#2a3546] bg-[#0c1017] px-2 text-sm text-zinc-100";
  const importBtn = (target: typeof importTarget.current) => (
    <button
      type="button"
      onClick={() => pickImport(target)}
      className="flex shrink-0 items-center gap-1 rounded-lg border border-[#2a3546] px-2.5 text-xs text-zinc-300 transition-colors hover:bg-[#1c2430]"
    >
      <Upload className="h-3.5 w-3.5" /> {t("wz.import")}
    </button>
  );

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-lg overflow-y-auto border-[#232d3d] bg-[#121722] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-[var(--gc-accent)]" /> {t("wz.title")}
          </DialogTitle>
          <DialogDescription className="sr-only">{t("wz.hint")}</DialogDescription>
        </DialogHeader>
        <p className="text-xs leading-relaxed text-zinc-400">{t("wz.hint")}</p>
        <input
          ref={fileRef}
          type="file"
          aria-label={t("mp.importFiles")}
          multiple
          accept="video/*,audio/*,image/*"
          className="hidden"
          onChange={(e) => void importFiles(e.target.files)}
        />

        <label htmlFor="wz-voice" className="flex flex-col gap-1 text-xs font-medium text-zinc-300">
          {t("wz.voice")}
          <span className="flex gap-2">
            <select id="wz-voice" value={voiceId} onChange={(e) => setVoiceId(e.target.value)} className={selectCls}>
              <option value="">{t("wz.none")}</option>
              {audios.map((m) => (
                <option key={m.id} value={m.id}>{m.name} · {m.duration.toFixed(1)}s</option>
              ))}
            </select>
            {importBtn("voice")}
          </span>
        </label>

        <label htmlFor="wz-background" className="flex flex-col gap-1 text-xs font-medium text-zinc-300">
          {t("wz.background")}
          <span className="flex gap-2">
            <select id="wz-background" value={bgId} onChange={(e) => setBgId(e.target.value)} className={selectCls}>
              <option value="">{t("wz.none")}</option>
              {visuals.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
            {importBtn("bg")}
          </span>
        </label>

        <label htmlFor="wz-music" className="flex flex-col gap-1 text-xs font-medium text-zinc-300">
          {t("wz.music")}
          <span className="flex gap-2">
            <select id="wz-music" value={musicId} onChange={(e) => setMusicId(e.target.value)} className={selectCls}>
              <option value="">{t("wz.none")}</option>
              {audios.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
            {importBtn("music")}
          </span>
        </label>

        <div className="flex flex-col gap-1 text-xs font-medium text-zinc-300">
          <span className="flex items-center justify-between">
            {t("wz.poses")}
            {importBtn("poses")}
          </span>
          {images.length === 0 ? (
            <p className="text-xs font-normal text-zinc-500">{t("wz.none")}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {images.map((m) => {
                const active = poseIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setPoseIds((prev) => (active ? prev.filter((x) => x !== m.id) : [...prev, m.id]))
                    }
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs ${
                      active
                        ? "border-[var(--gc-accent)] bg-[var(--gc-accent-10)] text-zinc-50"
                        : "border-[#2a3546] text-zinc-400"
                    }`}
                  >
                    {m.thumbnail && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={m.thumbnail} alt="" className="h-6 w-6 rounded object-cover" />
                    )}
                    <span className="max-w-28 truncate">{m.name}</span>
                    {active && <span className="font-bold text-[var(--gc-accent)]">{poseIds.indexOf(m.id) + 1}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={hook}
              onChange={(e) => setHook(e.target.checked)}
              className="h-4 w-4 accent-[var(--gc-accent)]"
            />
            {t("wz.hook")}
          </label>
          <label htmlFor="wz-caption-style" className="flex items-center gap-2 text-xs text-zinc-300">
            {t("wz.captionStyle")}
            <select
              id="wz-caption-style"
              value={presetId}
              onChange={(e) => setPresetId(e.target.value)}
              className="h-8 rounded-lg border border-[#2a3546] bg-[#0c1017] px-2 text-xs text-zinc-100"
            >
              {CAPTION_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
        </div>

        {busy ? (
          <div className="flex gap-2">
            <Button disabled className="flex-1 gap-1.5 bg-[var(--gc-accent)] font-semibold text-black">
              <Loader2 className="h-4 w-4 animate-spin" /> {busy}
            </Button>
            <Button
              variant="outline"
              onClick={() => cancelTranscription()}
              className="border-[#2a3546] bg-transparent text-zinc-200 hover:bg-[#1c2430]"
            >
              {t("wz.cancel")}
            </Button>
          </div>
        ) : (
          <Button
            onClick={() => void build()}
            disabled={!voiceId}
            className="gap-1.5 bg-[var(--gc-accent)] font-semibold text-black hover:bg-[var(--gc-accent-hover)]"
          >
            <Sparkles className="h-4 w-4" /> {t("wz.build")}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
