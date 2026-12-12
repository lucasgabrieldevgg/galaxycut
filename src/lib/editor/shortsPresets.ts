// GalaxyCut — templates/presets de Shorts (lacuna CapCut P0).
// Um preset = formato + estilo/posição de legenda + palavras por caixa,
// aplicados de uma vez. Não apaga clipe nenhum: muda o "molde" do projeto.
import { SHORTS_TEMPLATE } from "./shortsTemplate";

export interface ShortsPreset {
  id: string;
  nameKey: string;
  descKey: string;
  project: { width: number; height: number; fps: number };
  captionPresetId: string;
  captionMaxWords: 1 | 2 | 3 | 4;
  captionPos: { x: number; y: number };
  /** texto de gancho sugerido (entra como clipe editável, se pedido) */
  hookText?: string;
}

export const SHORTS_PRESETS: ShortsPreset[] = [
  {
    id: "galaxiatop",
    nameKey: "tpl.galaxiatop",
    descKey: "tpl.galaxiatopDesc",
    project: { width: 1080, height: 1920, fps: 30 },
    captionPresetId: SHORTS_TEMPLATE.captionPresetId,
    captionMaxWords: 2,
    captionPos: { x: SHORTS_TEMPLATE.captionX, y: SHORTS_TEMPLATE.captionY },
    hookText: "VOCÊ NÃO VAI ACREDITAR",
  },
  {
    id: "karaoke-viral",
    nameKey: "tpl.viral",
    descKey: "tpl.viralDesc",
    project: { width: 1080, height: 1920, fps: 30 },
    captionPresetId: "hormozi",
    captionMaxWords: 3,
    captionPos: { x: 0, y: 0.35 },
    hookText: "PARA TUDO E OLHA ISSO",
  },
  {
    id: "gameplay",
    nameKey: "tpl.gameplay",
    descKey: "tpl.gameplayDesc",
    project: { width: 1080, height: 1920, fps: 60 },
    captionPresetId: "karaoke-verde",
    captionMaxWords: 2,
    captionPos: { x: 0, y: -0.14 },
  },
  {
    id: "minimal",
    nameKey: "tpl.minimal",
    descKey: "tpl.minimalDesc",
    project: { width: 1080, height: 1920, fps: 30 },
    captionPresetId: "minimal",
    captionMaxWords: 4,
    captionPos: { x: 0, y: 0.62 },
  },
  {
    id: "podcast",
    nameKey: "tpl.podcast",
    descKey: "tpl.podcastDesc",
    project: { width: 1080, height: 1080, fps: 30 },
    captionPresetId: "box-word",
    captionMaxWords: 3,
    captionPos: { x: 0, y: 0.55 },
  },
  {
    id: "youtube",
    nameKey: "tpl.youtube",
    descKey: "tpl.youtubeDesc",
    project: { width: 1920, height: 1080, fps: 30 },
    captionPresetId: "cinema-box",
    captionMaxWords: 4,
    captionPos: { x: 0, y: 0.68 },
  },
];

export function presetById(id: string): ShortsPreset | null {
  return SHORTS_PRESETS.find((p) => p.id === id) ?? null;
}
