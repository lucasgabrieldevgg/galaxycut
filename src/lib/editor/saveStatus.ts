// GalaxyCut — estado HONESTO do salvamento (Fase 1, C-03).
// Antes o Ctrl+S dizia "salvo" sem conferir e o autosave engolia a falha
// de cota: o usuário só descobria no F5. Agora quem grava reporta aqui o
// resultado REAL e a TopBar mostra o indicador (salvo / salvo sem previews
// / NÃO salvou) o tempo todo — nunca afirma salvo sem ter salvo.
"use client";

import { create } from "zustand";

export type SaveStatusKind = "idle" | "saved" | "degraded" | "error";
export type SaveFailReason = "quota" | "invalid" | "error";

export interface SaveStatusState {
  status: SaveStatusKind;
  /** quando o último salvamento de verdade aconteceu */
  savedAt: number | null;
  reason: SaveFailReason | null;
  /** detalhe técnico curto (ex.: campos inválidos) pra diagnóstico */
  detail: string | null;
  reportSaved: (savedAt: number, degraded: boolean) => void;
  reportError: (reason: SaveFailReason, detail?: string) => void;
  reset: () => void;
}

export const useSaveStatus = create<SaveStatusState>((set) => ({
  status: "idle",
  savedAt: null,
  reason: null,
  detail: null,
  reportSaved: (savedAt, degraded) =>
    set({ status: degraded ? "degraded" : "saved", savedAt, reason: null, detail: null }),
  reportError: (reason, detail) => set({ status: "error", reason, detail: detail ?? null }),
  reset: () => set({ status: "idle", savedAt: null, reason: null, detail: null }),
}));
