// Paleta Ctrl+K: busca sem acento, ranking previsível, clipe exigido some sem seleção.
import { describe, expect, it } from "vitest";
import { COMMANDS, filterCommands, foldText } from "./commands";
import { nextShuttleRate, shuttleLabel } from "./shuttle";

const labels: Record<string, string> = {
  subtitles: "Legendas automáticas (Whisper)",
  captionSearch: "Buscar e substituir nas legendas",
  export: "Exportar vídeo",
  split: "Cortar clipe na agulha",
};
const labelOf = (c: { id: string }) => labels[c.id] ?? c.id;

describe("foldText", () => {
  it("tira acento e caixa", () => {
    expect(foldText("Legénda AUTOMÁTICA")).toBe("legenda automatica");
  });
});

describe("filterCommands", () => {
  it("busca vazia lista tudo (com clipe)", () => {
    expect(filterCommands("", labelOf).length).toBe(COMMANDS.length);
  });

  it("acha por sinônimo sem acento", () => {
    const ids = filterCommands("karaoke", labelOf).map((c) => c.id);
    expect(ids).toContain("subtitles");
    expect(filterCommands("locucao", labelOf).map((c) => c.id)).toContain("tts");
  });

  it("todos os termos precisam casar", () => {
    const ids = filterCommands("legenda substituir", labelOf).map((c) => c.id);
    expect(ids[0]).toBe("captionSearch");
    expect(filterCommands("legenda xyzzy", labelOf)).toEqual([]);
  });

  it("comando que exige clipe some sem seleção", () => {
    const ids = filterCommands("cortar", labelOf, { hasClip: false }).map((c) => c.id);
    expect(ids).not.toContain("split");
  });

  it("ids únicos e todo comando tem grupo/keywords", () => {
    expect(new Set(COMMANDS.map((c) => c.id)).size).toBe(COMMANDS.length);
    for (const c of COMMANDS) {
      expect(c.labelKey).toMatch(/^cp\./);
      expect(c.keywords.length).toBeGreaterThan(3);
    }
  });
});

describe("shuttle J/K/L", () => {
  it("L sobe a escada 1→2→4→8 e trava no teto", () => {
    let r = 0;
    r = nextShuttleRate(r, 1); expect(r).toBe(1);
    r = nextShuttleRate(r, 1); expect(r).toBe(2);
    r = nextShuttleRate(r, 1); expect(r).toBe(4);
    r = nextShuttleRate(r, 1); expect(r).toBe(8);
    r = nextShuttleRate(r, 1); expect(r).toBe(8);
  });

  it("J espelha pra trás; trocar de direção recomeça em 1×", () => {
    expect(nextShuttleRate(0, -1)).toBe(-1);
    expect(nextShuttleRate(-2, -1)).toBe(-4);
    expect(nextShuttleRate(8, -1)).toBe(-1);
    expect(nextShuttleRate(-8, 1)).toBe(1);
  });

  it("rótulo legível", () => {
    expect(shuttleLabel(0)).toBe("parado");
    expect(shuttleLabel(2)).toBe("2×");
    expect(shuttleLabel(-4)).toContain("4×");
  });
});
