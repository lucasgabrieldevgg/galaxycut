// GalaxyCut — auto-reframe: centraliza o assunto (rosto ou região de
// maior energia visual) no formato do projeto, sem cortar o importante.
// Detecção: FaceDetector nativo quando existe; senão, centro de massa
// da "energia" da imagem (bordas/contraste) em grade reduzida — leve
// pro notebook fraco e honesto: é saliência simples, não IA de rosto.

export interface SubjectBox {
  /** centro normalizado 0..1 na mídia */
  cx: number;
  cy: number;
  /** tamanho normalizado (fração da largura/altura) */
  w: number;
  h: number;
  source: "face" | "saliency" | "center";
}

/**
 * Centro de massa da energia visual: pixels que diferem dos vizinhos
 * (borda/contraste) pesam mais. Entrada: RGBA reduzido (ex.: 96×54).
 * Imagem chapada (sem energia) → centro.
 */
export function saliencyCenter(
  rgba: Uint8ClampedArray | number[],
  width: number,
  height: number
): SubjectBox {
  if (width < 3 || height < 3 || rgba.length < width * height * 4) {
    return { cx: 0.5, cy: 0.5, w: 0.5, h: 0.5, source: "center" };
  }
  const lum = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return (rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114) / 255;
  };
  let sum = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let syy = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const gx = Math.abs(lum(x + 1, y) - lum(x - 1, y));
      const gy = Math.abs(lum(x, y + 1) - lum(x, y - 1));
      // viés leve pro centro (assunto raramente está colado na borda)
      const dx = x / width - 0.5;
      const dy = y / height - 0.5;
      const centerBias = Math.max(0.25, 1 - (dx * dx + dy * dy) * 1.6);
      const wgt = (gx + gy) * centerBias;
      if (wgt <= 0.001) continue;
      sum += wgt;
      sx += wgt * (x / width);
      sy += wgt * (y / height);
      sxx += wgt * (x / width) ** 2;
      syy += wgt * (y / height) ** 2;
    }
  }
  if (sum <= 0) return { cx: 0.5, cy: 0.5, w: 0.5, h: 0.5, source: "center" };
  const cx = sx / sum;
  const cy = sy / sum;
  const spreadX = Math.sqrt(Math.max(0, sxx / sum - cx * cx));
  const spreadY = Math.sqrt(Math.max(0, syy / sum - cy * cy));
  return {
    cx,
    cy,
    w: Math.min(1, spreadX * 3),
    h: Math.min(1, spreadY * 3),
    source: "saliency",
  };
}

export interface ReframeResult {
  x: number; // -1..1
  y: number;
  scale: number;
}

/**
 * Converte o assunto em posição/escala do clipe: escala de cover (enche
 * o quadro) e desloca pra o assunto cair no centro — clampado pra nunca
 * mostrar vazio fora da mídia. Render usa contain + x/y em -1..1.
 */
export function reframeTransform(
  subject: SubjectBox,
  mediaW: number,
  mediaH: number,
  projectW: number,
  projectH: number,
  opts?: { zoom?: number; targetCy?: number }
): ReframeResult {
  if (!mediaW || !mediaH || !projectW || !projectH) return { x: 0, y: 0, scale: 1 };
  const contain = Math.min(projectW / mediaW, projectH / mediaH);
  const cover = Math.max(projectW / mediaW, projectH / mediaH);
  const zoom = Math.max(1, opts?.zoom ?? 1);
  const scale = (cover / contain) * zoom;
  // tamanho desenhado da mídia em fração do projeto
  const drawnW = (mediaW * contain * scale) / projectW;
  const drawnH = (mediaH * contain * scale) / projectH;
  // deslocamento desejado: centro do assunto → centro do quadro
  // (targetCy permite assunto um pouco acima do centro, ex.: rosto)
  const targetCy = opts?.targetCy ?? 0.5;
  let offX = (0.5 - subject.cx) * drawnW; // em fração da largura do projeto
  let offY = (targetCy - subject.cy) * drawnH;
  // clamp: a mídia precisa continuar cobrindo o quadro
  const maxOffX = Math.max(0, (drawnW - 1) / 2);
  const maxOffY = Math.max(0, (drawnH - 1) / 2);
  offX = Math.max(-maxOffX, Math.min(maxOffX, offX));
  offY = Math.max(-maxOffY, Math.min(maxOffY, offY));
  // x/y do editor: cx = W/2 + x*W/2 → x = 2*offX
  return { x: offX * 2, y: offY * 2, scale };
}
