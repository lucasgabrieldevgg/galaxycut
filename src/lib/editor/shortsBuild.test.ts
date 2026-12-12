// Montagem na timeline: 1 undo desfaz tudo, remontar não apaga trabalho manual.
import { beforeEach, describe, expect, it } from "vitest";
import { useProject } from "./store";
import { applyShortsPlan, trackForRole, SHORTS_AUTO_TAG } from "./shortsBuild";
import { planShort } from "./shortsPlan";
import { makeClip } from "./types";

const plan = () =>
  planShort({
    voiceMediaId: "voz",
    voiceDuration: 5.2,
    words: [
      { w: "Você", s: 0, e: 0.3 },
      { w: "não", s: 0.3, e: 0.55 },
      { w: "acreditar!", s: 0.8, e: 1.3 },
      { w: "Comenta", s: 4.1, e: 4.5 },
      { w: "aí!", s: 4.7, e: 5.2 },
    ],
    background: { mediaId: "game", kind: "video", duration: 10, width: 1920, height: 1080 },
    music: { mediaId: "musica", duration: 60 },
    poses: [{ mediaId: "pose1" }, { mediaId: "pose2" }],
    captionStyle: {},
  });

describe("applyShortsPlan", () => {
  beforeEach(() => {
    useProject.getState().clearProject();
    useProject.setState({ past: [], future: [] });
  });

  it("monta nas faixas certas, marca shorts-auto e força 1080×1920", () => {
    const res = applyShortsPlan(plan());
    const st = useProject.getState();
    expect(res.added).toBeGreaterThan(5);
    expect(st.project.width).toBe(1080);
    expect(st.project.height).toBe(1920);
    expect(st.clips.every((c) => c.tag === SHORTS_AUTO_TAG)).toBe(true);
    const voice = st.clips.find((c) => c.mediaId === "voz");
    expect(voice?.trackId).toBe("A1");
    expect(voice?.enhance).toBe(true);
    expect(st.clips.find((c) => c.mediaId === "musica")?.trackId).toBe("A2");
    expect(st.clips.find((c) => c.mediaId === "game")?.trackId).toBe("V1");
  });

  it("um Ctrl+Z desfaz a montagem inteira", () => {
    applyShortsPlan(plan());
    expect(useProject.getState().clips.length).toBeGreaterThan(0);
    useProject.getState().undo();
    expect(useProject.getState().clips).toHaveLength(0);
  });

  it("remontar substitui o automático e preserva o manual", () => {
    applyShortsPlan(plan());
    const manual = makeClip({ kind: "text", trackId: "T-texto", start: 0, duration: 1 });
    useProject.setState((s) => ({ clips: [...s.clips, manual] }));
    const before = useProject.getState().clips.length;
    const res = applyShortsPlan(plan());
    const st = useProject.getState();
    expect(res.removedAuto).toBeGreaterThan(0);
    expect(st.clips.some((c) => c.id === manual.id)).toBe(true);
    expect(st.clips.length).toBe(before); // trocou, não duplicou
  });

  it("trackForRole com faixas renomeadas cai no fallback por tipo", () => {
    const tracks = [
      { id: "x1", kind: "text" as const, name: "T", muted: false, hidden: false },
      { id: "x2", kind: "video" as const, name: "V cima", muted: false, hidden: false },
      { id: "x3", kind: "video" as const, name: "V baixo", muted: false, hidden: false },
      { id: "x4", kind: "audio" as const, name: "A cima", muted: false, hidden: false },
      { id: "x5", kind: "audio" as const, name: "A baixo", muted: false, hidden: false },
    ];
    expect(trackForRole(tracks, "background")).toBe("x3");
    expect(trackForRole(tracks, "voice")).toBe("x5");
    expect(trackForRole(tracks, "caption")).toBe("x1");
  });
});
