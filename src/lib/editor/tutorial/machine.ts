// GalaxyCut — tutorial dinâmico: máquina de estados pura (testável sem DOM).
//
//   idle ──START──▶ active ──NEXT (último)──▶ completed
//                     │  ▲
//              PAUSE/ │  │ RESUME
//              ESC    ▼  │
//                   paused
//   active/paused ──SKIP──▶ skipped
//   completed/skipped ──START──▶ active (recomeça do passo 0: botão "?")
//
// Nenhuma transição prende a pessoa: de "active" sempre dá pra pausar
// (Esc/X), pular ou avançar manualmente, mesmo sem cumprir a verificação.

import { clampStepIndex, TUTORIAL_STEPS } from "./steps";

export type TutorialStatus = "idle" | "active" | "paused" | "completed" | "skipped";

export interface TutorialState {
  status: TutorialStatus;
  stepIndex: number;
}

export type TutorialEvent =
  /** abre pelo botão "?": retoma de onde parou se estava no meio, senão recomeça */
  | { type: "START" }
  /** primeira visita (sem registro salvo): abre no passo 0 */
  | { type: "AUTO_START" }
  | { type: "RESUME" }
  | { type: "NEXT" }
  /** verificação cumprida durante o passo — mesmo efeito do NEXT manual */
  | { type: "VERIFIED" }
  | { type: "BACK" }
  | { type: "GOTO"; stepIndex: number }
  /** Esc ou X: fecha agora, mas guarda o passo pra retomar depois */
  | { type: "PAUSE" }
  /** "Pular tutorial": fecha e não volta sozinho (só pelo "?") */
  | { type: "SKIP" };

export const initialTutorialState: TutorialState = { status: "idle", stepIndex: 0 };

export function tutorialReducer(
  state: TutorialState,
  event: TutorialEvent,
  total: number = TUTORIAL_STEPS.length,
): TutorialState {
  const last = Math.max(0, total - 1);
  switch (event.type) {
    case "AUTO_START":
      // só a primeira visita abre sozinha; quem já viu/pulou/pausou não é
      // surpreendido de novo ao entrar no editor
      return state.status === "idle" ? { status: "active", stepIndex: 0 } : state;
    case "START":
      if (state.status === "active") return state;
      if (state.status === "paused") return { status: "active", stepIndex: clampStepIndex(state.stepIndex, total) };
      // idle/completed/skipped: (re)começa do início
      return { status: "active", stepIndex: 0 };
    case "RESUME":
      return state.status === "paused"
        ? { status: "active", stepIndex: clampStepIndex(state.stepIndex, total) }
        : state;
    case "NEXT":
    case "VERIFIED": {
      if (state.status !== "active") return state;
      if (state.stepIndex >= last) return { status: "completed", stepIndex: last };
      return { status: "active", stepIndex: state.stepIndex + 1 };
    }
    case "BACK":
      if (state.status !== "active") return state;
      return { status: "active", stepIndex: Math.max(0, state.stepIndex - 1) };
    case "GOTO":
      if (state.status !== "active" && state.status !== "paused") return state;
      return { status: "active", stepIndex: clampStepIndex(event.stepIndex, total) };
    case "PAUSE":
      return state.status === "active"
        ? { status: "paused", stepIndex: clampStepIndex(state.stepIndex, total) }
        : state;
    case "SKIP":
      return state.status === "active" || state.status === "paused"
        ? { status: "skipped", stepIndex: clampStepIndex(state.stepIndex, total) }
        : state;
  }
}

/** estado inicial a partir do registro salvo (null = primeira visita) */
export function stateFromPersisted(
  saved: { status: "in-progress" | "completed" | "skipped"; stepIndex: number } | null,
  total: number = TUTORIAL_STEPS.length,
): TutorialState {
  if (!saved) return { status: "idle", stepIndex: 0 };
  if (saved.status === "in-progress") {
    // estava no meio: não reabre sozinho na cara da pessoa — fica pausado,
    // com o convite de retomar (chip) e o botão "?" sempre disponíveis
    return { status: "paused", stepIndex: clampStepIndex(saved.stepIndex, total) };
  }
  return { status: saved.status, stepIndex: clampStepIndex(saved.stepIndex, total) };
}
