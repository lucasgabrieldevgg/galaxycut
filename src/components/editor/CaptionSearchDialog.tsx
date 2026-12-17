// GalaxyCut — buscar/substituir nas legendas (Fase 3).
// Corrigir nome próprio que o Whisper ouviu errado em todas as caixinhas
// de uma vez, com um único Ctrl+Z desfazendo a correção inteira.
"use client";

import { useMemo, useState } from "react";
import { Search, Replace } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useProject } from "@/lib/editor/store";
import { engine } from "@/lib/editor/playback";
import { replaceInCaptions, searchCaptions } from "@/lib/editor/captionTools";
import { fmtTime } from "@/lib/editor/types";
import { useT } from "@/lib/editor/i18n";

export function CaptionSearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const clips = useProject((s) => s.clips);
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");

  const captionCount = useMemo(
    () => clips.filter((c) => c.kind === "text" && c.isCaption).length,
    [clips]
  );
  const hits = useMemo(() => searchCaptions(clips, query), [clips, query]);

  function replaceAll() {
    const patches = replaceInCaptions(clips, query, replacement);
    if (!patches.length) return;
    const st = useProject.getState();
    st.pushHistory();
    for (const p of patches) {
      const clip = st.clips.find((c) => c.id === p.clipId);
      if (!clip?.text) continue;
      st.updateClip(
        p.clipId,
        { text: { ...clip.text, content: p.content, words: p.words } },
        { history: false }
      );
    }
    engine.markDirty();
    toast.success(t("cap.replaced", { n: patches.length }));
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg border-[#232d3d] bg-[#121722] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Search className="h-4 w-4 text-[var(--gc-accent)]" /> {t("cap.searchTitle")}
          </DialogTitle>
          <DialogDescription className="sr-only">{t("a11y.captionDesc")}</DialogDescription>
        </DialogHeader>
        {captionCount === 0 ? (
          <p className="text-sm text-zinc-400">{t("cap.noCaptions")}</p>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("cap.searchPh")}
                aria-label={t("cap.searchPh")}
                className="h-10 rounded-lg border border-[#2a3546] bg-[#0c1017] px-3 text-sm text-zinc-100 outline-none focus:border-[var(--gc-accent)]"
              />
              <input
                value={replacement}
                onChange={(e) => setReplacement(e.target.value)}
                placeholder={t("cap.replacePh")}
                aria-label={t("cap.replacePh")}
                className="h-10 rounded-lg border border-[#2a3546] bg-[#0c1017] px-3 text-sm text-zinc-100 outline-none focus:border-[var(--gc-accent)]"
              />
            </div>
            {query.trim() && (
              <p className="text-xs text-zinc-400">
                {hits.length ? t("cap.found", { n: hits.length }) : t("cap.none")}
              </p>
            )}
            <div className="max-h-56 overflow-y-auto">
              {hits.map((h) => (
                <button
                  key={h.clipId}
                  type="button"
                  title={t("cap.jumpHint")}
                  onClick={() => {
                    useProject.getState().select(h.clipId);
                    engine.seek(h.start);
                  }}
                  className="flex w-full items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-zinc-300 transition-colors hover:bg-[#1c2430]"
                >
                  <span className="shrink-0 font-mono text-[11px] text-[var(--gc-accent)]">
                    {fmtTime(h.start)}
                  </span>
                  <span className="min-w-0 truncate">{h.text}</span>
                </button>
              ))}
            </div>
            <Button
              onClick={replaceAll}
              disabled={!hits.length || !replacement.trim()}
              className="gap-1.5 bg-[var(--gc-accent)] font-semibold text-black hover:bg-[var(--gc-accent-hover)]"
            >
              <Replace className="h-4 w-4" /> {t("cap.replaceAll", { n: hits.length })}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
