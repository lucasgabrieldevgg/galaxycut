// GalaxyCut — tutorial dinâmico: persistência em localStorage.
// Uma chave só, versionada, validada na leitura (registro corrompido ou de
// outra versão = primeira visita, nunca quebra a abertura do editor).

import { clampStepIndex } from "./steps";
import type { TutorialState } from "./machine";

export const TUTORIAL_STORAGE_KEY = "galaxycut_tutorial_v1";
/** evento global que o botão "?" (TopBar) dispara pra abrir/retomar */
export const TUTORIAL_OPEN_EVENT = "galaxycut:opentutorial";

export interface PersistedTutorial {
  v: 1;
  status: "in-progress" | "completed" | "skipped";
  stepIndex: number;
  updatedAt: number;
}

/** subconjunto do Storage que usamos — injetável nos testes */
export interface TutorialStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function parsePersistedTutorial(raw: string | null): PersistedTutorial | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<PersistedTutorial> | null;
    if (!data || typeof data !== "object") return null;
    if (data.v !== 1) return null;
    if (data.status !== "in-progress" && data.status !== "completed" && data.status !== "skipped") return null;
    if (typeof data.stepIndex !== "number" || !Number.isFinite(data.stepIndex)) return null;
    return {
      v: 1,
      status: data.status,
      stepIndex: clampStepIndex(data.stepIndex),
      updatedAt: typeof data.updatedAt === "number" && Number.isFinite(data.updatedAt) ? data.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

/** converte o estado da máquina no registro salvo (idle não salva nada) */
export function toPersistedTutorial(state: TutorialState, now: number = Date.now()): PersistedTutorial | null {
  switch (state.status) {
    case "active":
    case "paused":
      return { v: 1, status: "in-progress", stepIndex: clampStepIndex(state.stepIndex), updatedAt: now };
    case "completed":
      return { v: 1, status: "completed", stepIndex: clampStepIndex(state.stepIndex), updatedAt: now };
    case "skipped":
      return { v: 1, status: "skipped", stepIndex: clampStepIndex(state.stepIndex), updatedAt: now };
    case "idle":
      return null;
  }
}

function defaultStorage(): TutorialStorage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null; // localStorage bloqueado (modo privado etc.) — tutorial só não persiste
  }
}

export function loadPersistedTutorial(storage: TutorialStorage | null = defaultStorage()): PersistedTutorial | null {
  if (!storage) return null;
  try {
    return parsePersistedTutorial(storage.getItem(TUTORIAL_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function savePersistedTutorial(
  state: TutorialState,
  storage: TutorialStorage | null = defaultStorage(),
  now: number = Date.now(),
): void {
  const record = toPersistedTutorial(state, now);
  if (!storage || !record) return;
  try {
    storage.setItem(TUTORIAL_STORAGE_KEY, JSON.stringify(record));
  } catch {
    /* cota/bloqueio: o tutorial segue funcionando nesta sessão */
  }
}
