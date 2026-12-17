// GalaxyCut — paleta de comandos Ctrl+K (Fase 3: descoberta).
// Quem não sabe que botão direito existe acha qualquer função pelo nome.
// Teclado de verdade: ↑↓ navega, Enter executa, Esc fecha e devolve o foco.
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { filterCommands } from "@/lib/editor/commands";
import { useComboLabel } from "@/lib/editor/shortcuts";
import { useT } from "@/lib/editor/i18n";

export function CommandPalette({
  open,
  onClose,
  onRun,
  hasClip,
}: {
  open: boolean;
  onClose: () => void;
  onRun: (id: string) => void;
  hasClip: boolean;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const prevFocus = useRef<Element | null>(null);

  const results = useMemo(
    () => filterCommands(query, (c) => t(c.labelKey), { hasClip }),
    [query, hasClip, t]
  );

  // reset ao abrir (ajuste durante o render, sem effect em cascata)
  const [wasOpen, setWasOpen] = useState(false);
  if (open && !wasOpen) {
    setWasOpen(true);
    setQuery("");
    setSel(0);
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    prevFocus.current = document.activeElement;
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      cancelAnimationFrame(id);
      (prevFocus.current as HTMLElement | null)?.focus?.();
    };
  }, [open]);

  const selClamped = Math.min(sel, Math.max(0, results.length - 1));

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-idx="${selClamped}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selClamped]);

  if (!open) return null;

  const run = (id: string) => {
    onClose();
    onRun(id);
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-start justify-center bg-black/60 px-4 pt-[12dvh]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("cp.placeholder")}
        className="gc-pop-in w-full max-w-lg overflow-hidden rounded-xl border border-[#2a3546] bg-[#121722] shadow-[0_24px_64px_rgba(0,0,0,0.6)]"
      >
        <div className="flex items-center gap-2 border-b border-[#232d3d] px-3">
          <Search className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((s) => Math.min(results.length - 1, s + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((s) => Math.max(0, s - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                const cmd = results[selClamped];
                if (cmd) run(cmd.id);
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              }
            }}
            placeholder={t("cp.placeholder")}
            aria-label={t("cp.placeholder")}
            className="h-11 w-full bg-transparent text-sm text-zinc-100 outline-none placeholder:text-zinc-500"
          />
          <kbd className="shrink-0 rounded border border-[#2a3546] bg-[#0c1017] px-1.5 py-0.5 text-[10px] text-zinc-400">
            Esc
          </kbd>
        </div>
        <div ref={listRef} role="listbox" aria-label={t("cp.placeholder")} className="max-h-[46dvh] overflow-y-auto p-1.5">
          {results.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-zinc-400">{t("cp.empty")}</p>
          )}
          {results.map((cmd, i) => (
            <CommandRow
              key={cmd.id}
              idx={i}
              active={i === selClamped}
              label={t(cmd.labelKey)}
              group={t(cmd.groupKey)}
              shortcutId={cmd.shortcutId}
              onHover={() => setSel(i)}
              onRun={() => run(cmd.id)}
            />
          ))}
        </div>
        <p className="border-t border-[#232d3d] px-3 py-1.5 text-[10px] text-zinc-500">{t("cp.hint")}</p>
      </div>
    </div>
  );
}

function CommandRow({
  idx,
  active,
  label,
  group,
  shortcutId,
  onHover,
  onRun,
}: {
  idx: number;
  active: boolean;
  label: string;
  group: string;
  shortcutId?: string;
  onHover: () => void;
  onRun: () => void;
}) {
  const combo = useComboLabel(shortcutId ?? "");
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      data-idx={idx}
      onMouseMove={onHover}
      onClick={onRun}
      className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] transition-colors ${
        active ? "bg-[var(--gc-accent-15)] text-zinc-50" : "text-zinc-300"
      }`}
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="shrink-0 text-[10px] uppercase tracking-wide text-zinc-500">{group}</span>
      {shortcutId && combo !== "—" && (
        <kbd className="shrink-0 rounded border border-[#2a3546] bg-[#0c1017] px-1.5 py-0.5 text-[10px] text-zinc-400">
          {combo}
        </kbd>
      )}
    </button>
  );
}
