// GalaxyCut — tutorial dinâmico: posicionamento do cartão (puro, testável).
//
// Regras por tamanho de tela:
// - celular (<640px de largura) ou tela baixa deitada: cartão vira folha
//   ancorada embaixo ("sheet"), acima da barra de navegação do editor —
//   nunca cobre o alvo com um cartão flutuante apertado;
// - tablet/desktop: cartão ao lado do alvo no lado preferido do passo,
//   virando pro lado oposto quando não cabe, sempre preso dentro da tela;
// - sem alvo (boas-vindas/fim) ou alvo sumido: cartão centralizado.

export interface RectLike {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SizeLike {
  width: number;
  height: number;
}

export type CardSide = "top" | "bottom" | "left" | "right" | "center" | "sheet";

export interface CardPlacement {
  x: number;
  y: number;
  side: CardSide;
  mode: "anchored" | "sheet" | "center";
}

export interface PlacementInput {
  /** retângulo do alvo em coordenadas da janela; null = sem alvo */
  target: RectLike | null;
  viewport: SizeLike;
  card: SizeLike;
  preferredSide?: "top" | "bottom" | "left" | "right";
  /** respiro mínimo até as bordas da janela */
  margin?: number;
  /** distância entre alvo e cartão */
  gap?: number;
  /** espaço reservado embaixo (barra de navegação mobile + safe-area) */
  bottomInset?: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** retângulo do destaque: alvo com respiro, preso dentro da janela */
export function spotlightRect(target: RectLike, viewport: SizeLike, pad = 6): RectLike {
  const x = clamp(target.x - pad, 0, Math.max(0, viewport.width));
  const y = clamp(target.y - pad, 0, Math.max(0, viewport.height));
  const right = clamp(target.x + target.width + pad, x, viewport.width);
  const bottom = clamp(target.y + target.height + pad, y, viewport.height);
  return { x, y, width: right - x, height: bottom - y };
}

function isSheetViewport(viewport: SizeLike): boolean {
  // celular em pé, ou celular deitado (altura baixa demais pra flutuar)
  return viewport.width < 640 || viewport.height < 480;
}

export function computeCardPlacement(input: PlacementInput): CardPlacement {
  const margin = input.margin ?? 12;
  const gap = input.gap ?? 14;
  const bottomInset = input.bottomInset ?? 0;
  const { viewport, card, target } = input;
  const cardW = Math.min(card.width, Math.max(0, viewport.width - margin * 2));
  const cardH = Math.min(card.height, Math.max(0, viewport.height - margin * 2 - bottomInset));
  const maxX = Math.max(margin, viewport.width - margin - cardW);
  const maxY = Math.max(margin, viewport.height - margin - bottomInset - cardH);

  if (isSheetViewport(viewport)) {
    return {
      x: clamp((viewport.width - cardW) / 2, margin, maxX),
      y: maxY,
      side: "sheet",
      mode: "sheet",
    };
  }

  if (!target || target.width <= 0 || target.height <= 0) {
    return {
      x: clamp((viewport.width - cardW) / 2, margin, maxX),
      y: clamp((viewport.height - bottomInset - cardH) / 2, margin, maxY),
      side: "center",
      mode: "center",
    };
  }

  const preferred = input.preferredSide ?? "bottom";
  const fits: Record<"top" | "bottom" | "left" | "right", boolean> = {
    bottom: target.y + target.height + gap + cardH <= viewport.height - margin - bottomInset,
    top: target.y - gap - cardH >= margin,
    right: target.x + target.width + gap + cardW <= viewport.width - margin,
    left: target.x - gap - cardW >= margin,
  };
  const opposite: Record<string, "top" | "bottom" | "left" | "right"> = {
    top: "bottom",
    bottom: "top",
    left: "right",
    right: "left",
  };
  // preferido → oposto → qualquer um que caiba → preferido mesmo (preso na tela)
  const order = [preferred, opposite[preferred], "bottom", "right", "top", "left"] as const;
  const side = order.find((s) => fits[s]) ?? preferred;

  const centerX = target.x + target.width / 2 - cardW / 2;
  const centerY = target.y + target.height / 2 - cardH / 2;
  let x = centerX;
  let y = centerY;
  if (side === "bottom") y = target.y + target.height + gap;
  if (side === "top") y = target.y - gap - cardH;
  if (side === "right") x = target.x + target.width + gap;
  if (side === "left") x = target.x - gap - cardW;

  return {
    x: clamp(x, margin, maxX),
    y: clamp(y, margin, maxY),
    side,
    mode: "anchored",
  };
}
