// GalaxyCut — tutorial dinâmico: textos locais do módulo (PT/EN/ES).
// Ficam aqui, e não no i18n.ts geral, pra o tutorial ser autossuficiente;
// o idioma atual vem do useLang (só leitura).

import type { LangId } from "../i18n";
import type { TutorialStepId } from "./steps";

export interface TutorialStrings {
  helpButton: string;
  dialogLabel: string;
  stepOf: string; // "{current} de {total}"
  next: string;
  back: string;
  skip: string;
  close: string;
  finish: string;
  start: string;
  resume: string;
  resumeHint: string;
  dismissResume: string;
  doneBadge: string;
  todoHint: string;
  continueWithout: string;
  steps: Record<TutorialStepId, { title: string; body: string }>;
}

export const TUTORIAL_STRINGS: Record<LangId, TutorialStrings> = {
  pt: {
    helpButton: "Tutorial do editor",
    dialogLabel: "Tutorial do editor",
    stepOf: "Passo {current} de {total}",
    next: "Continuar",
    back: "Voltar",
    skip: "Pular tutorial",
    close: "Fechar por agora (Esc)",
    finish: "Concluir",
    start: "Vamos lá",
    resume: "Continuar tutorial",
    resumeHint: "Você parou no passo {current} de {total}.",
    dismissResume: "Não mostrar de novo",
    doneBadge: "Feito!",
    todoHint: "Faça no editor — ou continue sem fazer, sem problema.",
    continueWithout: "Continuar sem fazer",
    steps: {
      welcome: {
        title: "Bem-vindo ao GalaxyCut",
        body: "Em poucos passos você importa, corta e exporta seu primeiro vídeo. O tutorial nunca prende você: dá pra pular, fechar com Esc e retomar depois pelo botão “?” no topo.",
      },
      media: {
        title: "Traga sua mídia",
        body: "Importe um vídeo, áudio ou foto neste painel (no celular, toque em “Mídia” na barra de baixo). Também dá pra buscar música e efeitos gratuitos aqui.",
      },
      timeline: {
        title: "Monte na timeline",
        body: "Arraste a mídia pra timeline — ou toque no “+” dela. É aqui que você corta (tecla S), move e empilha clipes, textos e sons.",
      },
      preview: {
        title: "Veja o resultado",
        body: "A prévia mostra seu vídeo como ele vai sair. Aperte o play (ou a barra de espaço) pra assistir e conferir os cortes.",
      },
      inspector: {
        title: "Ajuste o clipe",
        body: "Selecione um clipe na timeline e ajuste aqui: tamanho, posição, volume, velocidade, legendas e efeitos (no celular, toque em “Propriedades”).",
      },
      export: {
        title: "Exporte quando estiver pronto",
        body: "Este botão gera o vídeo final, sem marca d'água — inclusive nos formatos de Shorts/Reels. Não precisa exportar agora; é só saber onde fica.",
      },
      finish: {
        title: "Pronto, você já sabe o caminho",
        body: "Importar → timeline → prévia → ajustes → exportar. Se quiser rever, toque no “?” no topo. E Ctrl+K abre a busca de ferramentas a qualquer hora.",
      },
    },
  },
  en: {
    helpButton: "Editor tutorial",
    dialogLabel: "Editor tutorial",
    stepOf: "Step {current} of {total}",
    next: "Continue",
    back: "Back",
    skip: "Skip tutorial",
    close: "Close for now (Esc)",
    finish: "Finish",
    start: "Let's go",
    resume: "Resume tutorial",
    resumeHint: "You stopped at step {current} of {total}.",
    dismissResume: "Don't show again",
    doneBadge: "Done!",
    todoHint: "Try it in the editor — or just continue without doing it.",
    continueWithout: "Continue without doing it",
    steps: {
      welcome: {
        title: "Welcome to GalaxyCut",
        body: "In a few steps you'll import, cut and export your first video. The tutorial never traps you: skip it, close it with Esc, and resume anytime with the “?” button at the top.",
      },
      media: {
        title: "Bring in your media",
        body: "Import a video, audio or photo in this panel (on mobile, tap “Media” in the bottom bar). You can also search free music and sound effects here.",
      },
      timeline: {
        title: "Build on the timeline",
        body: "Drag media onto the timeline — or tap its “+”. This is where you cut (S key), move and stack clips, text and sounds.",
      },
      preview: {
        title: "Watch the result",
        body: "The preview shows your video exactly as it will come out. Press play (or the space bar) to watch and check your cuts.",
      },
      inspector: {
        title: "Tweak the clip",
        body: "Select a clip on the timeline and adjust it here: size, position, volume, speed, captions and effects (on mobile, tap “Properties”).",
      },
      export: {
        title: "Export when you're ready",
        body: "This button renders the final video, with no watermark — including Shorts/Reels formats. No need to export now; just know where it lives.",
      },
      finish: {
        title: "That's the whole path",
        body: "Import → timeline → preview → tweaks → export. Tap the “?” at the top to see this again, and Ctrl+K opens the tool search anytime.",
      },
    },
  },
  es: {
    helpButton: "Tutorial del editor",
    dialogLabel: "Tutorial del editor",
    stepOf: "Paso {current} de {total}",
    next: "Continuar",
    back: "Volver",
    skip: "Saltar tutorial",
    close: "Cerrar por ahora (Esc)",
    finish: "Terminar",
    start: "Vamos",
    resume: "Continuar tutorial",
    resumeHint: "Te detuviste en el paso {current} de {total}.",
    dismissResume: "No mostrar de nuevo",
    doneBadge: "¡Hecho!",
    todoHint: "Hazlo en el editor — o sigue sin hacerlo, sin problema.",
    continueWithout: "Seguir sin hacerlo",
    steps: {
      welcome: {
        title: "Bienvenido a GalaxyCut",
        body: "En pocos pasos importarás, cortarás y exportarás tu primer video. El tutorial nunca te atrapa: puedes saltarlo, cerrarlo con Esc y retomarlo con el botón “?” de arriba.",
      },
      media: {
        title: "Trae tu material",
        body: "Importa un video, audio o foto en este panel (en el celular, toca “Medios” en la barra inferior). Aquí también puedes buscar música y efectos gratuitos.",
      },
      timeline: {
        title: "Arma en la línea de tiempo",
        body: "Arrastra el material a la línea de tiempo — o toca su “+”. Aquí cortas (tecla S), mueves y apilas clips, textos y sonidos.",
      },
      preview: {
        title: "Mira el resultado",
        body: "La vista previa muestra tu video tal como saldrá. Pulsa play (o la barra espaciadora) para verlo y revisar los cortes.",
      },
      inspector: {
        title: "Ajusta el clip",
        body: "Selecciona un clip en la línea de tiempo y ajústalo aquí: tamaño, posición, volumen, velocidad, subtítulos y efectos (en el celular, toca “Propiedades”).",
      },
      export: {
        title: "Exporta cuando estés listo",
        body: "Este botón genera el video final, sin marca de agua — también en formatos de Shorts/Reels. No hace falta exportar ahora; solo saber dónde está.",
      },
      finish: {
        title: "Listo, ya conoces el camino",
        body: "Importar → línea de tiempo → vista previa → ajustes → exportar. Toca el “?” de arriba para verlo otra vez, y Ctrl+K abre el buscador de herramientas.",
      },
    },
  },
};

export function fillTemplate(template: string, vars: Record<string, string | number>): string {
  let out = template;
  for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  return out;
}
