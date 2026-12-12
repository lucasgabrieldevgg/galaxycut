// GalaxyCut — registro de comandos da paleta Ctrl+K (Fase 3).
// Lógica pura: lista de comandos + busca tolerante a acento/caixa.
// A execução mora no EditorShell (ele conhece diálogos e o motor).
// Regra: todo comando aqui precisa FUNCIONAR de verdade — nada de item
// decorativo que só mostra toast de "em breve".

export interface CommandDef {
  id: string;
  /** chave i18n do rótulo */
  labelKey: string;
  /** chave i18n do grupo */
  groupKey: string;
  /** palavras extras de busca (sinônimos, sem acento) */
  keywords: string;
  /** id do atalho em shortcuts.ts (mostra o combo atual), se houver */
  shortcutId?: string;
  /** só faz sentido com clipe selecionado */
  needsClip?: boolean;
}

export const COMMANDS: CommandDef[] = [
  // montar / IA
  { id: "shortsWizard", labelKey: "cp.cmdShortsWizard", groupKey: "cp.groupCreate", keywords: "short galaxiatop montar automatico ai gravei narracao gameplay poses" },
  { id: "guidedShort", labelKey: "cp.cmdGuided", groupKey: "cp.groupCreate", keywords: "primeiro short guiado tutorial passo a passo comecar" },
  { id: "templates", labelKey: "cp.cmdTemplates", groupKey: "cp.groupCreate", keywords: "template modelo preset shorts formato vertical legenda viral" },
  { id: "tts", labelKey: "cp.cmdTts", groupKey: "cp.groupCreate", keywords: "tts voz texto fala narrar piper portugues locução locutora" },
  { id: "bgRemove", labelKey: "cp.cmdBgRemove", groupKey: "cp.groupCreate", keywords: "remover fundo recorte chroma transparente pessoa pose", needsClip: true },
  // legendas
  { id: "subtitles", labelKey: "cp.cmdSubtitles", groupKey: "cp.groupCaptions", keywords: "legenda automatica whisper karaoke transcricao ia" },
  { id: "captionSearch", labelKey: "cp.cmdCaptionSearch", groupKey: "cp.groupCaptions", keywords: "buscar substituir legenda texto corrigir palavra" },
  { id: "exportSrt", labelKey: "cp.cmdExportSrt", groupKey: "cp.groupCaptions", keywords: "exportar srt legenda arquivo youtube" },
  { id: "exportVtt", labelKey: "cp.cmdExportVtt", groupKey: "cp.groupCaptions", keywords: "exportar vtt webvtt legenda arquivo" },
  // edição
  { id: "split", labelKey: "cp.cmdSplit", groupKey: "cp.groupEdit", keywords: "cortar dividir split tesoura", shortcutId: "split", needsClip: true },
  { id: "duplicate", labelKey: "cp.cmdDuplicate", groupKey: "cp.groupEdit", keywords: "duplicar copiar clipe", shortcutId: "duplicate", needsClip: true },
  { id: "delete", labelKey: "cp.cmdDelete", groupKey: "cp.groupEdit", keywords: "apagar excluir remover clipe", shortcutId: "delete", needsClip: true },
  { id: "silence", labelKey: "cp.cmdSilence", groupKey: "cp.groupEdit", keywords: "silencio cortar pausas detector", shortcutId: "silence" },
  { id: "beatSync", labelKey: "cp.cmdBeatSync", groupKey: "cp.groupEdit", keywords: "batida beat sync musica ritmo corte sincronizar" },
  { id: "autoReframe", labelKey: "cp.cmdReframe", groupKey: "cp.groupEdit", keywords: "reframe enquadrar rosto vertical centralizar crop", needsClip: true },
  { id: "undo", labelKey: "cp.cmdUndo", groupKey: "cp.groupEdit", keywords: "desfazer voltar", shortcutId: "undo" },
  { id: "redo", labelKey: "cp.cmdRedo", groupKey: "cp.groupEdit", keywords: "refazer avancar", shortcutId: "redo" },
  // reprodução
  { id: "playPause", labelKey: "cp.cmdPlayPause", groupKey: "cp.groupPlay", keywords: "tocar pausar play pause reproduzir", shortcutId: "playPause" },
  { id: "shuttleFwd", labelKey: "cp.cmdShuttleFwd", groupKey: "cp.groupPlay", keywords: "avancar rapido shuttle velocidade l", shortcutId: "shuttleFwd" },
  { id: "shuttleBack", labelKey: "cp.cmdShuttleBack", groupKey: "cp.groupPlay", keywords: "voltar rapido re shuttle j", shortcutId: "shuttleBack" },
  { id: "goHome", labelKey: "cp.cmdGoHome", groupKey: "cp.groupPlay", keywords: "comeco inicio timeline", shortcutId: "goHome" },
  { id: "goEnd", labelKey: "cp.cmdGoEnd", groupKey: "cp.groupPlay", keywords: "fim final timeline", shortcutId: "goEnd" },
  // projeto
  { id: "export", labelKey: "cp.cmdExport", groupKey: "cp.groupProject", keywords: "exportar renderizar video mp4 baixar", shortcutId: "export" },
  { id: "save", labelKey: "cp.cmdSave", groupKey: "cp.groupProject", keywords: "salvar projeto", shortcutId: "save" },
  { id: "settings", labelKey: "cp.cmdSettings", groupKey: "cp.groupProject", keywords: "configuracoes ajustes preferencias atalhos", shortcutId: "settings" },
];

/** minúsculas sem acento — "legenda" acha "Legénda" e vice-versa */
export function foldText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Pontua um comando contra a busca: cada termo precisa aparecer no
 * rótulo/keywords (substring ou subsequência). -1 = não casa.
 * Termo no começo do rótulo vale mais (resultado previsível).
 */
export function scoreCommand(cmd: CommandDef, label: string, query: string): number {
  const q = foldText(query);
  if (!q) return 0;
  const hay = `${foldText(label)} ${foldText(cmd.keywords)}`;
  let score = 0;
  for (const term of q.split(/\s+/)) {
    const idx = hay.indexOf(term);
    if (idx >= 0) {
      score += idx === 0 ? 100 : 60 - Math.min(40, idx);
      continue;
    }
    // subsequência (ex.: "lgd" acha "legenda") — vale menos
    let pos = 0;
    for (const ch of hay) {
      if (ch === term[pos]) pos++;
      if (pos === term.length) break;
    }
    if (pos < term.length) return -1;
    score += 10;
  }
  return score;
}

/** Filtra e ordena comandos pra paleta. `labelOf` resolve o i18n. */
export function filterCommands(
  query: string,
  labelOf: (cmd: CommandDef) => string,
  opts?: { hasClip?: boolean }
): CommandDef[] {
  const hasClip = opts?.hasClip ?? true;
  return COMMANDS.map((cmd) => ({ cmd, score: scoreCommand(cmd, labelOf(cmd), query) }))
    .filter(({ cmd, score }) => score >= 0 && (hasClip || !cmd.needsClip))
    .sort((a, b) => b.score - a.score || a.cmd.id.localeCompare(b.cmd.id))
    .map(({ cmd }) => cmd);
}
