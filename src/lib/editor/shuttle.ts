// GalaxyCut — shuttle J/K/L (padrão de editor profissional).
// L avança (1×→2×→4×→8× a cada toque), J volta na mesma escada,
// K para. Tocar na direção oposta primeiro volta pra 1× dela
// (nunca pula de 8× pra frente direto pra 8× pra trás).
// Lógica pura; o motor (playback.ts) aplica a taxa no relógio.

export const SHUTTLE_STEPS = [1, 2, 4, 8] as const;

/** Próxima taxa ao apertar J (dir=-1) ou L (dir=+1). 0 = parado. */
export function nextShuttleRate(current: number, dir: -1 | 1): number {
  if (!Number.isFinite(current) || current === 0) return dir;
  const curDir = current > 0 ? 1 : -1;
  if (curDir !== dir) return dir; // trocou de direção: recomeça em 1×
  const mag = Math.abs(current);
  const idx = SHUTTLE_STEPS.findIndex((s) => s > mag + 0.001);
  return dir * (idx >= 0 ? SHUTTLE_STEPS[idx] : SHUTTLE_STEPS[SHUTTLE_STEPS.length - 1]);
}

/** Rótulo curto pra UI/toast: "2×", "◀◀ 4×", "parado". */
export function shuttleLabel(rate: number): string {
  if (!rate) return "parado";
  const mag = Math.abs(rate);
  return rate > 0 ? `${mag}×` : `◀◀ ${mag}×`;
}
