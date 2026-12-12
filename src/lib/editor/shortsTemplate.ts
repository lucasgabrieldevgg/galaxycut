// GalaxyCut — molde do Short GaláxiaTop em números (GalaxyCut AI MVP).
// UM lugar só pra ajustar o gosto: o plano (shortsPlan.ts) lê daqui,
// nenhum número do formato fica solto pelo código.
// Origem dos valores: plano-galaxycut-fase1-mvp.md + análise do formato
// (legenda a 43% da altura, música 0.7, gancho Anton/contorno vermelho,
// troca de pose por frase). Tamanhos finos = ajuste do dono vendo o
// preview (tarefa 12 do plano) — mudar aqui muda o próximo Short.

export const SHORTS_TEMPLATE = {
  /** projeto vertical padrão do Short */
  width: 1080,
  height: 1920,
  fps: 30,
  /**
   * Zona da legenda: 43% da altura a partir do topo.
   * Conversão (render.ts): cy = H/2 + y*H/2 → fração do topo = (1+y)/2.
   * 0.43 → y = 2*0.43 - 1 = -0.14.
   */
  captionY: -0.14,
  captionX: 0,
  /** palavras por caixinha de legenda (formato dele: 1–2) */
  captionMaxWords: 2,
  /** preset de legenda padrão do molde (o dono pode trocar no assistente) */
  captionPresetId: "amarelo",
  /** música oficial por baixo da voz (análise: volume 0.7, corte seco) */
  musicVolume: 0.7,
  /** personagem embaixo: centro a (1+0.58)/2 = 79% da altura */
  poseY: 0.58,
  poseX: 0,
  poseScale: 0.95,
  /** pose nunca troca mais rápido que isto (frase curta mantém a pose) */
  poseMinSec: 1.2,
  /** frase longa demais ganha troca no meio numa pausa natural */
  poseMaxSec: 4.5,
  /** gancho: primeira frase, palavra a palavra, zona alta (22% do topo) */
  hookY: -0.56,
  hookFont: "Anton, Impact, sans-serif",
  hookSize: 92,
  hookColor: "#FFFFFF",
  hookStrokeColor: "#EF4444", // contorno vermelho do formato
  hookStrokeW: 12,
  /**
   * Gancho e legenda coexistem em zonas diferentes (gancho no alto,
   * legenda a 43%) — decisão do MVP; virar true some com a legenda
   * durante a primeira frase.
   */
  suppressCaptionsDuringHook: false,
  /** voz entra com melhoria ligada (highpass + compressor) */
  voiceEnhance: true,
  /** gameplay curto repete (previsível) em vez de esticar/desacelerar */
  backgroundRepeat: true,
} as const;

/** fração da altura (0=topo) → y do editor (-1..1) */
export function yFromTopFraction(frac: number): number {
  return frac * 2 - 1;
}

/** y do editor (-1..1) → fração da altura a partir do topo */
export function topFractionFromY(y: number): number {
  return (y + 1) / 2;
}

/**
 * Escala pra COBRIR o quadro (cover) dado que o render usa contain
 * (base = min(W/sw, H/sh)): scale = max/min das razões.
 */
export function coverScale(
  mediaW: number,
  mediaH: number,
  projectW: number,
  projectH: number
): number {
  if (!mediaW || !mediaH || !projectW || !projectH) return 1;
  const contain = Math.min(projectW / mediaW, projectH / mediaH);
  const cover = Math.max(projectW / mediaW, projectH / mediaH);
  return cover / contain;
}
