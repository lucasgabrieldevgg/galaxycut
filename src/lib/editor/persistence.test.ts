// Fase 1 — persistência/histórico: C-03 (autosave honesto), C-04 (undo sem
// clipe órfão) e validação ao salvar/abrir/importar. Regressões da análise
// profunda (bugs-qa.md): nenhum desses casos pode voltar a falhar em silêncio.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeClip, type MediaMeta } from "./types";

// ---- localStorage falso com cota configurável ----
class FakeStorage {
  map = new Map<string, string>();
  /** valores maiores que isso lançam QuotaExceededError */
  maxValueLength = Infinity;
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (v.length > this.maxValueLength) {
      const e = new Error("quota");
      e.name = "QuotaExceededError";
      throw e;
    }
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

let storage: FakeStorage;

function mediaMeta(id = "m1"): MediaMeta {
  return { id, name: "video.mp4", kind: "video", duration: 10, width: 1080, height: 1920, source: "local" };
}

function validSnapshot(name = "Minha edição") {
  return {
    project: { name, width: 1080, height: 1920, fps: 30 },
    tracks: [{ id: "V1", kind: "video" as const, name: "Vídeo 1", muted: false, hidden: false }],
    clips: [makeClip({ id: "c1", kind: "video", mediaId: "m1", trackId: "V1", start: 0, duration: 5, inPoint: 0, outPoint: 5 })],
    media: [mediaMeta()],
    folders: [],
  };
}

beforeEach(() => {
  storage = new FakeStorage();
  vi.stubGlobal("localStorage", storage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("C-03 · autosave não mente quando a cota estoura", () => {
  it("saveProjectSnapshot devolve falha de cota e NÃO atualiza o índice nem apaga o snapshot bom", async () => {
    const projects = await import("./projects");
    const ok = projects.saveProjectSnapshot("p1", validSnapshot("Versão boa"));
    expect(ok.ok).toBe(true);
    const savedAtBefore = projects.getSavedAt("p1");

    storage.maxValueLength = 10; // nada mais cabe
    const res = projects.saveProjectSnapshot("p1", validSnapshot("Versão nova que não coube"));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("quota");
    // índice não finge salvamento novo; snapshot antigo continua abrível
    expect(projects.getSavedAt("p1")).toBe(savedAtBefore);
    expect(projects.loadProject("p1")?.project.name).toBe("Versão boa");
  });

  it("quando só os previews pesam (peaks/miniatura), salva versão enxuta e avisa que degradou", async () => {
    const projects = await import("./projects");
    const snap = validSnapshot();
    snap.media[0].peaks = Array.from({ length: 900 }, () => 0.123456789);
    snap.media[0].thumbnail = "data:image/jpeg;base64," + "A".repeat(20000);
    // cota que só aceita o snapshot sem peaks/miniatura
    storage.maxValueLength = 4000;
    const res = projects.saveProjectSnapshot("p2", snap);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.degraded).toBe(true);
    const loaded = projects.loadProject("p2");
    expect(loaded?.clips).toHaveLength(1);
    expect(loaded?.media[0].peaks).toBeUndefined();
    expect(loaded?.media[0].thumbnail).toBeUndefined();
  });

  it("saveToStorage propaga o resultado e o indicador fica em erro (nunca 'salvo')", async () => {
    const store = await import("./store");
    const { useSaveStatus } = await import("./saveStatus");
    store.setActiveProject("p3");
    store.useProject.setState({ ...validSnapshot(), past: [], future: [] });
    storage.maxValueLength = 10;
    const res = store.saveToStorage();
    expect(res?.ok).toBe(false);
    expect(useSaveStatus.getState().status).toBe("error");
    expect(useSaveStatus.getState().reason).toBe("quota");

    storage.maxValueLength = Infinity;
    const res2 = store.saveToStorage();
    expect(res2?.ok).toBe(true);
    expect(useSaveStatus.getState().status).toBe("saved");
    store.setActiveProject(null);
  });

  it("backup exportável faz roundtrip e backup inválido é rejeitado sem tocar no atual", async () => {
    const { buildProjectBackup, parseProjectBackup } = await import("./projectValidation");
    const backup = buildProjectBackup(validSnapshot());
    const parsed = parseProjectBackup(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.snapshot.project.name).toBe("Minha edição");

    const bad = parseProjectBackup(JSON.stringify({ app: "galaxycut", version: 1, snapshot: { project: { name: 42 } } }));
    expect(bad.ok).toBe(false);
    expect(parseProjectBackup("não é json").ok).toBe(false);
  });

  it("idbPut resolve false quando o IndexedDB recusa por cota (falha assíncrona não some)", async () => {
    vi.resetModules();
    const fakeDb = {
      objectStoreNames: { contains: () => true },
      transaction: () => ({
        objectStore: () => ({
          put: () => {
            const req: Record<string, unknown> = {};
            queueMicrotask(() => {
              const err = new Error("quota");
              err.name = "QuotaExceededError";
              req.error = err;
              (req.onerror as (() => void) | undefined)?.();
            });
            return req;
          },
        }),
      }),
    };
    vi.stubGlobal("indexedDB", {
      open: () => {
        const req: Record<string, unknown> = { result: fakeDb };
        queueMicrotask(() => (req.onsuccess as (() => void) | undefined)?.());
        return req;
      },
    });
    const { idbPut } = await import("./mediaDB");
    await expect(idbPut("m-quota", new Blob(["x"]))).resolves.toBe(false);
    vi.resetModules();
  });
});

describe("C-04 · desfazer após remover mídia não cria clipe órfão", () => {
  it("remove + undo restaura clipe COM o arquivo; redo remove de novo e undo traz de volta", async () => {
    const store = await import("./store");
    const { registry } = await import("./media");
    registry.put("m1", new Blob(["video-bytes"]), { persist: false });
    store.useProject.setState({ ...validSnapshot(), past: [], future: [], selectedId: null, selectedIds: [] });

    store.useProject.getState().removeMedia("m1");
    expect(store.useProject.getState().media).toHaveLength(0);
    expect(store.useProject.getState().clips).toHaveLength(0);

    store.useProject.getState().undo();
    const s = store.useProject.getState();
    expect(s.media).toHaveLength(1);
    expect(s.clips).toHaveLength(1);
    expect(registry.hasBlob("m1")).toBe(true); // o arquivo voltou junto
    expect(s.media[0].missing).toBeFalsy();

    store.useProject.getState().redo();
    expect(store.useProject.getState().media).toHaveLength(0);
    store.useProject.getState().undo();
    expect(store.useProject.getState().media).toHaveLength(1);
    expect(registry.hasBlob("m1")).toBe(true);
    registry.drop("m1");
  });

  it("undo de mídia cujo arquivo sumiu de verdade marca missing (explicação, não silêncio)", async () => {
    const store = await import("./store");
    const { registry } = await import("./media");
    registry.drop("m-sumiu");
    const snap = validSnapshot();
    snap.media = [mediaMeta("m-sumiu")];
    snap.clips = [makeClip({ id: "c9", kind: "video", mediaId: "m-sumiu", trackId: "V1", start: 0, duration: 5, outPoint: 5 })];
    const loaded = store.useProject.getState().loadSnapshot({
      ...validSnapshot("Atual"),
      clips: [],
      media: [],
      past: [snap],
      future: [],
    });
    expect(loaded).toBe(true);
    store.useProject.getState().undo();
    const s = store.useProject.getState();
    expect(s.media).toHaveLength(1);
    expect(s.media[0].missing).toBe(true);
  });

  it("arquivo retido é liberado quando o histórico que podia restaurá-lo envelhece", async () => {
    const store = await import("./store");
    const { registry } = await import("./media");
    registry.put("m-velha", new Blob(["bytes"]), { persist: false });
    const snap = validSnapshot();
    snap.media = [mediaMeta("m-velha")];
    snap.clips = [makeClip({ id: "c8", kind: "video", mediaId: "m-velha", trackId: "V1", start: 0, duration: 5, outPoint: 5 })];
    store.useProject.setState({ ...snap, past: [], future: [] });
    store.useProject.getState().removeMedia("m-velha");
    expect(registry.hasBlob("m-velha")).toBe(true); // retido pro undo
    // A-07: pushHistory sem mudança é clique (não envelhece nada) — o
    // histórico envelhece com EDIÇÕES de verdade
    for (let i = 0; i < 70; i++) {
      store.useProject.getState().pushHistory();
      store.useProject.setState((st) => ({ project: { ...st.project, width: 1080 + (i % 2) } }));
    }
    expect(registry.hasBlob("m-velha")).toBe(false); // sem undo possível → libera
  });
});

describe("validação ao salvar/abrir/importar", () => {
  it("validateProjectSnapshot rejeita os casos da prova (width string, height negativo, tracks string, clipe quebrado)", async () => {
    const { validateProjectSnapshot } = await import("./projectValidation");
    const bad = {
      project: { name: "X", width: "abc", height: -5, fps: 30 },
      tracks: "nope",
      clips: [{ id: "c1", kind: "video", trackId: "V1", start: "0", duration: -2 }],
      media: [],
    };
    const res = validateProjectSnapshot(bad);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.join(" ")).toMatch(/project\.width/);
      expect(res.errors.join(" ")).toMatch(/tracks/);
    }
  });

  it("rejeita versão futura, faixa desconhecida e clipe apontando pra mídia inexistente", async () => {
    const { validateProjectSnapshot } = await import("./projectValidation");
    expect(validateProjectSnapshot({ ...validSnapshot(), version: 99 }).ok).toBe(false);
    const orphanTrack = validSnapshot();
    orphanTrack.clips[0].trackId = "ZZ";
    expect(validateProjectSnapshot(orphanTrack).ok).toBe(false);
    const orphanMedia = validSnapshot();
    orphanMedia.clips[0].mediaId = "não-existe";
    expect(validateProjectSnapshot(orphanMedia).ok).toBe(false);
    expect(validateProjectSnapshot(null).ok).toBe(false);
    expect(validateProjectSnapshot("texto").ok).toBe(false);
  });

  it("aceita snapshot válido atual e legado sem campo de versão", async () => {
    const { validateProjectSnapshot, SNAPSHOT_VERSION } = await import("./projectValidation");
    expect(validateProjectSnapshot(validSnapshot()).ok).toBe(true);
    expect(validateProjectSnapshot({ ...validSnapshot(), version: SNAPSHOT_VERSION }).ok).toBe(true);
  });

  it("loadProject devolve null pra snapshot inválido/corrompido e loadProjectResult explica", async () => {
    const projects = await import("./projects");
    storage.map.set("galaxycut_project_bad", JSON.stringify({ project: { name: "X", width: "abc", height: -5, fps: 30 }, tracks: "nope", clips: [], media: [] }));
    expect(projects.loadProject("bad")).toBeNull();
    const res = projects.loadProjectResult("bad");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("invalid");

    storage.map.set("galaxycut_project_corrupt", "{json quebrado");
    expect(projects.loadProject("corrupt")).toBeNull();
    expect(projects.loadProjectResult("corrupt").ok).toBe(false);
    expect(projects.loadProjectResult("não-existe").ok).toBe(false);
  });

  it("loadSnapshot inválido devolve false e NÃO corrompe o projeto atual", async () => {
    const store = await import("./store");
    store.useProject.setState({ ...validSnapshot("Projeto atual"), past: [], future: [] });
    const before = store.useProject.getState().clips.length;
    const ok = store.useProject.getState().loadSnapshot({
      project: { name: "Quebrado", width: "abc", height: -5, fps: 30 },
      tracks: "nope",
      clips: [{ id: "c1", kind: "video", trackId: "V1", start: "0", duration: -2 }],
      media: [],
    } as never);
    expect(ok).toBe(false);
    expect(store.useProject.getState().project.name).toBe("Projeto atual");
    expect(store.useProject.getState().clips).toHaveLength(before);
  });

  it("saveProjectSnapshot recusa gravar snapshot inválido (não persiste lixo)", async () => {
    const projects = await import("./projects");
    const res = projects.saveProjectSnapshot("p-bad", {
      project: { name: "X", width: "abc", height: -5, fps: 30 },
      tracks: "nope",
      clips: [],
      media: [],
    } as never);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("invalid");
    expect(storage.map.has("galaxycut_project_p-bad")).toBe(false);
  });
});
