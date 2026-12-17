// GalaxyCut — tutorial dinâmico: definição dos passos (núcleo puro).
// Cada passo aponta pra um alvo real da interface via [data-tutorial="…"]
// e, quando dá, tem uma verificação lida do estado de verdade do projeto.
// Passo sem verificação (ou verificação não cumprida) NUNCA prende a
// pessoa: o botão de continuar está sempre disponível.

export type TutorialStepId =
  | "welcome"
  | "media"
  | "timeline"
  | "preview"
  | "inspector"
  | "export"
  | "finish";

/** o que o passo consegue conferir sozinho no estado do editor */
export type TutorialCheck = "none" | "media" | "clip" | "playing" | "selection";

export interface TutorialStep {
  id: TutorialStepId;
  /** valor do atributo data-tutorial do alvo; null = cartão centralizado */
  target: string | null;
  check: TutorialCheck;
  /** lado preferido do cartão em relação ao alvo (placement pode virar) */
  preferredSide: "top" | "bottom" | "left" | "right";
}

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  { id: "welcome", target: null, check: "none", preferredSide: "bottom" },
  { id: "media", target: "media", check: "media", preferredSide: "right" },
  { id: "timeline", target: "timeline", check: "clip", preferredSide: "top" },
  { id: "preview", target: "preview", check: "playing", preferredSide: "bottom" },
  { id: "inspector", target: "inspector", check: "selection", preferredSide: "left" },
  { id: "export", target: "export", check: "none", preferredSide: "bottom" },
  { id: "finish", target: null, check: "none", preferredSide: "bottom" },
] as const;

/** fatos mínimos do editor que as verificações leem (sem acoplar na store) */
export interface TutorialFacts {
  mediaCount: number;
  clipCount: number;
  hasSelection: boolean;
  playing: boolean;
}

/**
 * O passo já foi cumprido de verdade?
 * - "media": importou algo (ou já tem clipe, que implica mídia/texto no projeto)
 * - "clip": existe pelo menos um clipe na timeline
 * - "playing": a prévia está tocando agora
 * - "selection": um clipe está selecionado
 * - "none": passo só de leitura — devolve false (não é "não feito", é
 *   "não verificável"; quem chama decide como mostrar)
 */
export function isStepSatisfied(step: TutorialStep, facts: TutorialFacts): boolean {
  switch (step.check) {
    case "media":
      return facts.mediaCount > 0 || facts.clipCount > 0;
    case "clip":
      return facts.clipCount > 0;
    case "playing":
      return facts.playing;
    case "selection":
      return facts.hasSelection;
    case "none":
      return false;
  }
}

export function clampStepIndex(index: number, total: number = TUTORIAL_STEPS.length): number {
  if (!Number.isFinite(index) || total <= 0) return 0;
  return Math.min(total - 1, Math.max(0, Math.floor(index)));
}
