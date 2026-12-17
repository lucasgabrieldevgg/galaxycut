// GalaxyCut — tutorial dinâmico (overlay).
// Spotlight + cartão que NUNCA prendem a pessoa: o escurecimento é
// pointer-events-none (dá pra clicar no editor inteiro, inclusive no alvo),
// Esc/X pausam guardando o passo, "Pular" encerra, e o botão "?" da TopBar
// retoma/recomeça a qualquer hora. Sem som. Respeita prefers-reduced-motion.
// Some da frente quando um diálogo modal abre (ex.: exportar) e volta depois.
"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Play, X } from "lucide-react";
import { useProject, usePlayback } from "@/lib/editor/store";
import { useLang } from "@/lib/editor/i18n";
import { TUTORIAL_STEPS, isStepSatisfied, type TutorialFacts } from "@/lib/editor/tutorial/steps";
import { stateFromPersisted, tutorialReducer, type TutorialEvent, type TutorialState } from "@/lib/editor/tutorial/machine";
import {
  TUTORIAL_OPEN_EVENT,
  loadPersistedTutorial,
  savePersistedTutorial,
} from "@/lib/editor/tutorial/persistence";
import {
  computeCardPlacement,
  spotlightRect,
  type RectLike,
  type SizeLike,
} from "@/lib/editor/tutorial/placement";
import { TUTORIAL_STRINGS, fillTemplate } from "@/lib/editor/tutorial/strings";

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/** algum diálogo modal (Radix) aberto por cima? o tutorial sai da frente */
function modalDialogOpen(): boolean {
  return !!document.querySelector('[role="dialog"][aria-modal="true"]');
}

function findTargetRect(target: string | null): RectLike | null {
  if (!target) return null;
  const els = document.querySelectorAll<HTMLElement>(`[data-tutorial="${target}"]`);
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return { x: r.x, y: r.y, width: r.width, height: r.height };
  }
  return null;
}

const sameRect = (a: RectLike | null, b: RectLike | null) =>
  a === b ||
  (!!a && !!b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5);

export function TutorialOverlay() {
  const lang = useLang((s) => s.lang);
  const s = TUTORIAL_STRINGS[lang];
  const reducedMotion = usePrefersReducedMotion();

  // EditorShell só monta no cliente (dynamic ssr:false) — ler o registro
  // salvo já no primeiro render evita piscar o cartão na cara de quem volta
  const [state, dispatch] = useReducer(
    (st: TutorialState, ev: TutorialEvent) => tutorialReducer(st, ev),
    undefined,
    () => stateFromPersisted(loadPersistedTutorial()),
  );
  const step = TUTORIAL_STEPS[state.stepIndex];
  const active = state.status === "active";

  const mediaCount = useProject((st) => st.media.length);
  const clipCount = useProject((st) => st.clips.length);
  const hasSelection = useProject((st) => !!st.selectedId);
  const playing = usePlayback((st) => st.playing);
  const facts: TutorialFacts = { mediaCount, clipCount, hasSelection, playing };
  const satisfied = isStepSatisfied(step, facts);

  const [targetRect, setTargetRect] = useState<RectLike | null>(null);
  const [viewport, setViewport] = useState<SizeLike>(() =>
    typeof window !== "undefined"
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1280, height: 800 },
  );
  const [cardSize, setCardSize] = useState<SizeLike>({ width: 340, height: 230 });
  const [dialogOpen, setDialogOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const focusOnOpenRef = useRef(false);
  const factsRef = useRef(facts);
  factsRef.current = facts;
  const entrySatisfiedRef = useRef(false);

  // primeira visita: abre sozinho uma única vez (depois só pelo "?"/retomar)
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (autoStartedRef.current) return;
    autoStartedRef.current = true;
    if (state.status === "idle") dispatch({ type: "AUTO_START" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // persiste cada mudança (passo atual / pausado / pulado / concluído)
  useEffect(() => {
    savePersistedTutorial(state);
  }, [state]);

  // botão "?" da TopBar: retoma de onde parou ou recomeça
  useEffect(() => {
    const open = () => {
      focusOnOpenRef.current = true;
      dispatch({ type: "START" });
    };
    window.addEventListener(TUTORIAL_OPEN_EVENT, open);
    return () => window.removeEventListener(TUTORIAL_OPEN_EVENT, open);
  }, []);

  // foco só quando a pessoa pediu pra abrir (?/retomar) — nunca rouba o
  // foco de quem está editando, nem no avanço automático
  useEffect(() => {
    if (active && focusOnOpenRef.current) {
      focusOnOpenRef.current = false;
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [active, state.stepIndex]);

  // Esc pausa (guardando o passo) — mas se um diálogo modal está aberto,
  // o Esc é dele (fechar exportação etc.), não do tutorial
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || modalDialogOpen()) return;
      e.preventDefault();
      e.stopPropagation();
      dispatch({ type: "PAUSE" });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active]);

  // acompanha alvo/janela/diálogo: resize, scroll e um pulso leve pros
  // painéis que animam/redimensionam sem disparar evento (arrastar divisor)
  useEffect(() => {
    if (!active) return;
    const measure = () => {
      setViewport((v) =>
        v.width === window.innerWidth && v.height === window.innerHeight
          ? v
          : { width: window.innerWidth, height: window.innerHeight },
      );
      setTargetRect((prev) => {
        const next = findTargetRect(step.target);
        return sameRect(prev, next) ? prev : next;
      });
      setDialogOpen((prev) => {
        const next = modalDialogOpen();
        return prev === next ? prev : next;
      });
    };
    measure();
    const iv = setInterval(measure, 300);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      clearInterval(iv);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [active, step.target]);

  // alvo fora da tela (layout rolável)? traz pra vista sem forçar a pessoa
  useEffect(() => {
    if (!active || !step.target) return;
    const el = document.querySelector<HTMLElement>(`[data-tutorial="${step.target}"]`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const outside = r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth;
    if (outside) el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reducedMotion ? "auto" : "smooth" });
  }, [active, step.target, state.stepIndex, reducedMotion]);

  // mede o cartão de verdade (texto muda com idioma/passo) pro placement
  useEffect(() => {
    const el = cardRef.current;
    if (!active || !el) return;
    const update = () =>
      setCardSize((prev) =>
        Math.abs(prev.width - el.offsetWidth) < 1 && Math.abs(prev.height - el.offsetHeight) < 1
          ? prev
          : { width: el.offsetWidth, height: el.offsetHeight },
      );
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [active, state.stepIndex, lang, dialogOpen]);

  // verificação: registra se já estava cumprida ao ENTRAR no passo (aí o
  // avanço é manual, sem pular na cara de quem já tinha feito) e avança
  // sozinho só quando a pessoa cumpre DURANTE o passo
  useEffect(() => {
    entrySatisfiedRef.current = isStepSatisfied(step, factsRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.stepIndex, active]);

  useEffect(() => {
    if (!active || dialogOpen || step.check === "none" || !satisfied || entrySatisfiedRef.current) return;
    const timer = setTimeout(() => dispatch({ type: "VERIFIED" }), reducedMotion ? 400 : 800);
    return () => clearTimeout(timer);
  }, [active, dialogOpen, step.check, satisfied, state.stepIndex, reducedMotion]);

  if (state.status === "paused") {
    // convite discreto pra retomar — some no X (pula de vez) e o "?" continua lá
    return (
      <div className="fixed bottom-[calc(84px+env(safe-area-inset-bottom))] left-3 z-[75] flex items-center gap-1 rounded-full border border-[#2a3546] bg-[#0d121b]/95 py-1 pl-1 pr-1 shadow-[0_10px_30px_rgba(0,0,0,0.5)] backdrop-blur min-[900px]:bottom-4">
        <button
          type="button"
          onClick={() => {
            focusOnOpenRef.current = true;
            dispatch({ type: "RESUME" });
          }}
          className="flex min-h-11 items-center gap-2 rounded-full bg-[var(--gc-accent-15)] px-3.5 text-xs font-semibold text-[var(--gc-accent)] transition-colors hover:bg-[var(--gc-accent-25)]"
          title={fillTemplate(s.resumeHint, { current: state.stepIndex + 1, total: TUTORIAL_STEPS.length })}
        >
          <Play className="h-3.5 w-3.5" aria-hidden />
          {s.resume}
          <span className="font-normal text-zinc-400">
            {state.stepIndex + 1}/{TUTORIAL_STEPS.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => dispatch({ type: "SKIP" })}
          aria-label={s.dismissResume}
          title={s.dismissResume}
          className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-[#1c2430] hover:text-zinc-200"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
    );
  }

  if (!active || dialogOpen) return null;

  // barra de navegação do layout mobile/tablet em pé (mesma regra do useIsMobile)
  const mobileLayout = viewport.width < 900 || (viewport.height <= 500 && viewport.width <= 1024);
  const bottomInset = mobileLayout ? 84 : 0;
  const placement = computeCardPlacement({
    target: targetRect,
    viewport,
    card: cardSize,
    preferredSide: step.preferredSide,
    bottomInset,
  });
  const spot = targetRect ? spotlightRect(targetRect, viewport) : null;
  const copy = s.steps[step.id];
  const isFirst = state.stepIndex === 0;
  const isLast = state.stepIndex === TUTORIAL_STEPS.length - 1;
  const stepLabel = fillTemplate(s.stepOf, { current: state.stepIndex + 1, total: TUTORIAL_STEPS.length });
  const nextLabel = isFirst ? s.start : isLast ? s.finish : step.check !== "none" && !satisfied ? s.continueWithout : s.next;
  const glide = reducedMotion ? "" : "transition-[left,top,width,height] duration-300 ease-out";

  return (
    <>
      {/* anúncio pra leitor de tela a cada passo (e quando cumpre a ação) */}
      <div aria-live="polite" role="status" className="sr-only">
        {stepLabel}: {copy.title}
        {step.check !== "none" && satisfied ? ` — ${s.doneBadge}` : ""}
      </div>

      {spot ? (
        <div
          aria-hidden
          className={`pointer-events-none fixed z-[74] rounded-xl border-2 border-[var(--gc-accent)] shadow-[0_0_0_9999px_rgba(3,6,10,0.62),0_0_24px_var(--gc-accent-40)] ${glide}`}
          style={{ left: spot.x, top: spot.y, width: spot.width, height: spot.height }}
        />
      ) : (
        <div aria-hidden className="pointer-events-none fixed inset-0 z-[74] bg-[rgba(3,6,10,0.55)]" />
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-label={s.dialogLabel}
        aria-describedby="gc-tutorial-body"
        className={`fixed z-[75] w-[min(360px,calc(100dvw-24px))] overflow-y-auto rounded-2xl border border-[#2a3546] bg-[#0d121b] p-4 text-zinc-200 shadow-[0_18px_50px_rgba(0,0,0,0.6)] ${glide}`}
        style={{
          left: placement.x,
          top: placement.y,
          maxHeight: `calc(100dvh - ${bottomInset + 24}px)`,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">{stepLabel}</span>
          <button
            type="button"
            onClick={() => dispatch({ type: "PAUSE" })}
            aria-label={s.close}
            title={s.close}
            className="-mr-1.5 -mt-1.5 flex h-10 w-10 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-[#1c2430] hover:text-zinc-100"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <h2
          ref={headingRef}
          tabIndex={-1}
          className="mt-0.5 text-base font-bold leading-snug text-zinc-50 outline-none"
        >
          {copy.title}
        </h2>
        <p id="gc-tutorial-body" className="mt-1.5 text-sm leading-relaxed text-zinc-300">
          {copy.body}
        </p>

        {step.check !== "none" &&
          (satisfied ? (
            <p className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--gc-accent)]">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--gc-accent)] text-black">
                <Check className="h-3.5 w-3.5" aria-hidden />
              </span>
              {s.doneBadge}
            </p>
          ) : (
            <p className="mt-2.5 text-xs leading-relaxed text-zinc-400">{s.todoHint}</p>
          ))}

        <div
          className="mt-3.5 h-1 overflow-hidden rounded-full bg-[#1c2430]"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={TUTORIAL_STEPS.length}
          aria-valuenow={state.stepIndex + 1}
          aria-label={stepLabel}
        >
          <div
            className={`h-full rounded-full bg-[var(--gc-accent)] ${reducedMotion ? "" : "transition-[width] duration-300"}`}
            style={{ width: `${((state.stepIndex + 1) / TUTORIAL_STEPS.length) * 100}%` }}
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => dispatch({ type: "SKIP" })}
            className="mr-auto min-h-10 rounded-lg px-2.5 text-xs font-medium text-zinc-400 transition-colors hover:bg-[#1c2430] hover:text-zinc-200"
          >
            {s.skip}
          </button>
          {!isFirst && (
            <button
              type="button"
              onClick={() => dispatch({ type: "BACK" })}
              className="flex min-h-10 items-center gap-1 rounded-lg border border-[#2a3546] bg-[#111827] px-3 text-xs font-semibold text-zinc-200 transition-colors hover:bg-[#1c2430]"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
              {s.back}
            </button>
          )}
          <button
            type="button"
            onClick={() => dispatch({ type: "NEXT" })}
            className="flex min-h-10 items-center gap-1 rounded-lg bg-[var(--gc-accent)] px-3.5 text-xs font-bold text-black transition-colors hover:bg-[var(--gc-accent-hover)]"
          >
            {nextLabel}
            {!isLast && <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
          </button>
        </div>
      </div>
    </>
  );
}
