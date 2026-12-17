// GalaxyCut — barra de ferramentas que ROLA com setinhas dos dois lados:
// quando os itens não cabem, as setas mostram que há mais e rolam ao tocar
// (nada fica escondido fora da tela sem indicação).
"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "@/lib/editor/i18n";

export function ToolbarScroll({ className = "", children }: { className?: string; children: ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [canL, setCanL] = useState(false);
  const [canR, setCanR] = useState(false);

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setCanL(el.scrollLeft > 4);
    setCanR(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    update();
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    // itens entram/saem (ex.: selecionar clipe) → re-mede
    const mo = new MutationObserver(update);
    mo.observe(el, { childList: true, subtree: true });
    addEventListener("resize", update);
    return () => {
      ro.disconnect();
      mo.disconnect();
      removeEventListener("resize", update);
    };
  }, [update]);

  const scrollBy = (dx: number) =>
    ref.current?.scrollBy({
      left: dx,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  const arrowCls =
    "absolute inset-y-0 z-20 flex w-9 items-center justify-center text-zinc-100 transition-opacity";
  return (
    <div className="relative w-full min-w-0 max-w-full shrink-0 overflow-hidden">
      <div ref={ref} onScroll={update} className={`gc-toolbar-scroll w-full min-w-0 max-w-full ${className}`}>
        {children}
      </div>
      {canL && (
        <button
          type="button"
          aria-label={t("tl.scrollLeft")}
          title={t("tl.scrollLeft")}
          onClick={() => scrollBy(-240)}
          className={`${arrowCls} left-0 bg-gradient-to-r from-[#0c1017] via-[#0c1017]/90 to-transparent pr-2`}
        >
          <ChevronLeft className="h-5 w-5 drop-shadow" />
        </button>
      )}
      {canR && (
        <button
          type="button"
          aria-label={t("tl.scrollRight")}
          title={t("tl.scrollRight")}
          onClick={() => scrollBy(240)}
          className={`${arrowCls} right-0 bg-gradient-to-l from-[#0c1017] via-[#0c1017]/90 to-transparent pl-2`}
        >
          <ChevronRight className="h-5 w-5 drop-shadow" />
        </button>
      )}
    </div>
  );
}
