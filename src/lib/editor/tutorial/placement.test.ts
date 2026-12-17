// Tutorial dinâmico: o cartão cabe na tela em celular, tablet e desktop,
// sem cobrir a barra de navegação mobile nem vazar pelas bordas.
import { describe, expect, it } from "vitest";
import { computeCardPlacement, spotlightRect } from "./placement";

const card = { width: 340, height: 220 };

describe("computeCardPlacement — celular", () => {
  it("vira folha embaixo, acima da navegação (bottomInset)", () => {
    const p = computeCardPlacement({
      target: { x: 0, y: 100, width: 390, height: 300 },
      viewport: { width: 390, height: 780 },
      card: { width: 366, height: 200 },
      preferredSide: "right",
      bottomInset: 84,
    });
    expect(p.mode).toBe("sheet");
    expect(p.x).toBe(12);
    expect(p.y + 200).toBeLessThanOrEqual(780 - 84);
    expect(p.y).toBeGreaterThan(0);
  });

  it("celular deitado (altura baixa) também usa folha, mesmo com largura de tablet", () => {
    const p = computeCardPlacement({
      target: { x: 400, y: 40, width: 300, height: 200 },
      viewport: { width: 800, height: 360 },
      card,
      bottomInset: 84,
    });
    expect(p.mode).toBe("sheet");
    expect(p.y).toBeGreaterThanOrEqual(12);
    expect(p.y + card.height).toBeLessThanOrEqual(360 - 84 + 12); // preso na tela
  });

  it("cartão maior que a tela é preso nas margens", () => {
    const p = computeCardPlacement({
      target: null,
      viewport: { width: 320, height: 480 },
      card: { width: 500, height: 500 },
    });
    expect(p.x).toBe(12);
    expect(p.y).toBeGreaterThanOrEqual(12);
  });
});

describe("computeCardPlacement — tablet/desktop", () => {
  const desktop = { width: 1440, height: 900 };

  it("respeita o lado preferido quando cabe (mídia → direita)", () => {
    const p = computeCardPlacement({
      target: { x: 0, y: 48, width: 300, height: 500 },
      viewport: desktop,
      card,
      preferredSide: "right",
    });
    expect(p).toMatchObject({ mode: "anchored", side: "right" });
    expect(p.x).toBe(300 + 14);
  });

  it("vira pro lado oposto quando o preferido não cabe (exportar no canto)", () => {
    const p = computeCardPlacement({
      target: { x: 1330, y: 8, width: 100, height: 32 },
      viewport: desktop,
      card,
      preferredSide: "right",
    });
    expect(p.side).toBe("left");
    expect(p.x + card.width).toBeLessThanOrEqual(desktop.width - 12);
  });

  it("timeline embaixo: cartão vai pra cima do alvo", () => {
    const p = computeCardPlacement({
      target: { x: 0, y: 520, width: 1440, height: 380 },
      viewport: desktop,
      card,
      preferredSide: "top",
    });
    expect(p.side).toBe("top");
    expect(p.y + card.height).toBeLessThanOrEqual(520);
  });

  it("tablet em pé (768px): ancorado e dentro da tela", () => {
    const p = computeCardPlacement({
      target: { x: 0, y: 48, width: 220, height: 500 },
      viewport: { width: 768, height: 1024 },
      card,
      preferredSide: "right",
    });
    expect(p.mode).toBe("anchored");
    expect(p.x).toBeGreaterThanOrEqual(12);
    expect(p.x + card.width).toBeLessThanOrEqual(768 - 12);
    expect(p.y + card.height).toBeLessThanOrEqual(1024 - 12);
  });

  it("sem alvo (boas-vindas/fim) centraliza", () => {
    const p = computeCardPlacement({ target: null, viewport: desktop, card });
    expect(p).toMatchObject({ mode: "center", side: "center" });
    expect(p.x).toBeCloseTo((1440 - card.width) / 2);
    expect(p.y).toBeCloseTo((900 - card.height) / 2);
  });

  it("alvo degenerado (0×0, sumiu do layout) cai pro centro, não quebra", () => {
    const p = computeCardPlacement({
      target: { x: 10, y: 10, width: 0, height: 0 },
      viewport: desktop,
      card,
    });
    expect(p.mode).toBe("center");
  });

  it("alvo parcialmente fora da tela: cartão continua visível inteiro", () => {
    const p = computeCardPlacement({
      target: { x: -80, y: 850, width: 300, height: 200 },
      viewport: desktop,
      card,
      preferredSide: "bottom",
    });
    expect(p.x).toBeGreaterThanOrEqual(12);
    expect(p.y).toBeGreaterThanOrEqual(12);
    expect(p.x + card.width).toBeLessThanOrEqual(desktop.width - 12);
    expect(p.y + card.height).toBeLessThanOrEqual(desktop.height - 12);
  });
});

describe("spotlightRect", () => {
  it("adiciona respiro ao redor do alvo", () => {
    expect(spotlightRect({ x: 100, y: 100, width: 200, height: 80 }, { width: 1440, height: 900 })).toEqual({
      x: 94, y: 94, width: 212, height: 92,
    });
  });

  it("prende o destaque dentro da janela nas bordas", () => {
    const r = spotlightRect({ x: 0, y: 0, width: 100, height: 48 }, { width: 390, height: 780 });
    expect(r.x).toBe(0);
    expect(r.y).toBe(0);
    expect(r.x + r.width).toBeLessThanOrEqual(390);
    expect(r.y + r.height).toBeLessThanOrEqual(780);
  });
});
