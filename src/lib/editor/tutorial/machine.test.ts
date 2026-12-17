// Tutorial dinâmico: a máquina nunca prende a pessoa e retoma de onde parou.
import { describe, expect, it } from "vitest";
import { initialTutorialState, stateFromPersisted, tutorialReducer, type TutorialState } from "./machine";
import { TUTORIAL_STEPS, isStepSatisfied } from "./steps";
import {
  TUTORIAL_STORAGE_KEY,
  loadPersistedTutorial,
  parsePersistedTutorial,
  savePersistedTutorial,
  toPersistedTutorial,
  type TutorialStorage,
} from "./persistence";

const TOTAL = TUTORIAL_STEPS.length;
const active = (stepIndex: number): TutorialState => ({ status: "active", stepIndex });

describe("tutorialReducer", () => {
  it("AUTO_START só abre na primeira visita (idle)", () => {
    expect(tutorialReducer(initialTutorialState, { type: "AUTO_START" })).toEqual(active(0));
    expect(tutorialReducer({ status: "paused", stepIndex: 2 }, { type: "AUTO_START" })).toEqual({ status: "paused", stepIndex: 2 });
    expect(tutorialReducer({ status: "skipped", stepIndex: 1 }, { type: "AUTO_START" }).status).toBe("skipped");
    expect(tutorialReducer({ status: "completed", stepIndex: TOTAL - 1 }, { type: "AUTO_START" }).status).toBe("completed");
  });

  it("NEXT avança manualmente até concluir no último passo", () => {
    let s = active(0);
    for (let i = 0; i < TOTAL - 1; i++) s = tutorialReducer(s, { type: "NEXT" });
    expect(s).toEqual(active(TOTAL - 1));
    expect(tutorialReducer(s, { type: "NEXT" })).toEqual({ status: "completed", stepIndex: TOTAL - 1 });
  });

  it("VERIFIED tem o mesmo efeito do NEXT (e só quando ativo)", () => {
    expect(tutorialReducer(active(1), { type: "VERIFIED" })).toEqual(active(2));
    expect(tutorialReducer({ status: "paused", stepIndex: 1 }, { type: "VERIFIED" })).toEqual({ status: "paused", stepIndex: 1 });
  });

  it("BACK não passa do primeiro passo", () => {
    expect(tutorialReducer(active(0), { type: "BACK" })).toEqual(active(0));
    expect(tutorialReducer(active(3), { type: "BACK" })).toEqual(active(2));
  });

  it("PAUSE (Esc/X) guarda o passo e RESUME/START retomam dele", () => {
    const paused = tutorialReducer(active(3), { type: "PAUSE" });
    expect(paused).toEqual({ status: "paused", stepIndex: 3 });
    expect(tutorialReducer(paused, { type: "RESUME" })).toEqual(active(3));
    expect(tutorialReducer(paused, { type: "START" })).toEqual(active(3));
  });

  it("SKIP fecha de ativo ou pausado; START depois recomeça do zero", () => {
    expect(tutorialReducer(active(2), { type: "SKIP" })).toEqual({ status: "skipped", stepIndex: 2 });
    expect(tutorialReducer({ status: "paused", stepIndex: 2 }, { type: "SKIP" }).status).toBe("skipped");
    expect(tutorialReducer({ status: "skipped", stepIndex: 2 }, { type: "START" })).toEqual(active(0));
    expect(tutorialReducer({ status: "completed", stepIndex: TOTAL - 1 }, { type: "START" })).toEqual(active(0));
  });

  it("START com tutorial já aberto não reinicia nem perde o passo", () => {
    expect(tutorialReducer(active(4), { type: "START" })).toEqual(active(4));
  });

  it("GOTO prende o índice dentro dos passos", () => {
    expect(tutorialReducer(active(0), { type: "GOTO", stepIndex: 999 })).toEqual(active(TOTAL - 1));
    expect(tutorialReducer(active(0), { type: "GOTO", stepIndex: -5 })).toEqual(active(0));
    expect(tutorialReducer(initialTutorialState, { type: "GOTO", stepIndex: 2 })).toEqual(initialTutorialState);
  });

  it("eventos fora de hora são no-op (não ressuscitam tutorial fechado)", () => {
    const done: TutorialState = { status: "completed", stepIndex: TOTAL - 1 };
    expect(tutorialReducer(done, { type: "NEXT" })).toEqual(done);
    expect(tutorialReducer(done, { type: "PAUSE" })).toEqual(done);
    expect(tutorialReducer(initialTutorialState, { type: "SKIP" })).toEqual(initialTutorialState);
  });
});

describe("stateFromPersisted", () => {
  it("sem registro = primeira visita; no meio = pausado no passo salvo", () => {
    expect(stateFromPersisted(null)).toEqual({ status: "idle", stepIndex: 0 });
    expect(stateFromPersisted({ status: "in-progress", stepIndex: 2 })).toEqual({ status: "paused", stepIndex: 2 });
    expect(stateFromPersisted({ status: "completed", stepIndex: TOTAL - 1 }).status).toBe("completed");
    expect(stateFromPersisted({ status: "skipped", stepIndex: 1 }).status).toBe("skipped");
    expect(stateFromPersisted({ status: "in-progress", stepIndex: 999 }).stepIndex).toBe(TOTAL - 1);
  });
});

describe("persistência galaxycut_tutorial_v1", () => {
  function fakeStorage(): TutorialStorage & { map: Map<string, string> } {
    const map = new Map<string, string>();
    return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
  }

  it("salva e relê o passo (retomar depois de fechar o app)", () => {
    const storage = fakeStorage();
    savePersistedTutorial({ status: "paused", stepIndex: 3 }, storage, 1234);
    expect(storage.map.has(TUTORIAL_STORAGE_KEY)).toBe(true);
    expect(loadPersistedTutorial(storage)).toEqual({ v: 1, status: "in-progress", stepIndex: 3, updatedAt: 1234 });
  });

  it("completed/skipped persistem; idle não grava nada", () => {
    expect(toPersistedTutorial({ status: "completed", stepIndex: TOTAL - 1 }, 1)?.status).toBe("completed");
    expect(toPersistedTutorial({ status: "skipped", stepIndex: 0 }, 1)?.status).toBe("skipped");
    expect(toPersistedTutorial(initialTutorialState, 1)).toBeNull();
  });

  it("registro corrompido, de outra versão ou fora do intervalo não quebra", () => {
    expect(parsePersistedTutorial(null)).toBeNull();
    expect(parsePersistedTutorial("{quebrado")).toBeNull();
    expect(parsePersistedTutorial(JSON.stringify({ v: 2, status: "completed", stepIndex: 0 }))).toBeNull();
    expect(parsePersistedTutorial(JSON.stringify({ v: 1, status: "voando", stepIndex: 0 }))).toBeNull();
    expect(parsePersistedTutorial(JSON.stringify({ v: 1, status: "in-progress", stepIndex: "3" }))).toBeNull();
    expect(parsePersistedTutorial(JSON.stringify({ v: 1, status: "in-progress", stepIndex: 999 }))?.stepIndex).toBe(TOTAL - 1);
  });

  it("storage que lança (bloqueado) vira no-op", () => {
    const blocked: TutorialStorage = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
    };
    expect(loadPersistedTutorial(blocked)).toBeNull();
    expect(() => savePersistedTutorial(active(1), blocked)).not.toThrow();
  });
});

describe("isStepSatisfied (verificações de verdade)", () => {
  const byId = (id: string) => TUTORIAL_STEPS.find((s) => s.id === id)!;
  const empty = { mediaCount: 0, clipCount: 0, hasSelection: false, playing: false };

  it("media/clip/playing/selection leem os fatos certos", () => {
    expect(isStepSatisfied(byId("media"), empty)).toBe(false);
    expect(isStepSatisfied(byId("media"), { ...empty, mediaCount: 1 })).toBe(true);
    expect(isStepSatisfied(byId("media"), { ...empty, clipCount: 1 })).toBe(true);
    expect(isStepSatisfied(byId("timeline"), { ...empty, mediaCount: 1 })).toBe(false);
    expect(isStepSatisfied(byId("timeline"), { ...empty, clipCount: 1 })).toBe(true);
    expect(isStepSatisfied(byId("preview"), { ...empty, playing: true })).toBe(true);
    expect(isStepSatisfied(byId("inspector"), { ...empty, hasSelection: true })).toBe(true);
  });

  it("passo só de leitura nunca é 'verificado' (avanço é manual)", () => {
    const full = { mediaCount: 9, clipCount: 9, hasSelection: true, playing: true };
    expect(isStepSatisfied(byId("welcome"), full)).toBe(false);
    expect(isStepSatisfied(byId("export"), full)).toBe(false);
    expect(isStepSatisfied(byId("finish"), full)).toBe(false);
  });
});
