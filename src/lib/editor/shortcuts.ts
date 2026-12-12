// GalaxyCut — atalhos de teclado EDITÁVEIS (o dono seleciona outra tecla e redefine)
"use client";

import { create } from "zustand";

export interface ShortcutDef {
  id: string; // id da ação
  label: string; // o que a ação faz
  group: string;
  def: string; // combo padrão (ex: "ctrl+s")
  /** ações de referência (mouse etc) — aparecem na lista mas não são redefiníveis */
  fixed?: boolean;
}

/** Todas as ações que dão pra redefinir. */
export const SHORTCUT_DEFS: ShortcutDef[] = [
  // ---- Reprodução ----
  { id: "playPause", label: "Tocar / pausar", group: "Reprodução", def: "space" },
  { id: "frameBack", label: "Andar 1 quadro pra trás (Shift = 10)", group: "Reprodução", def: "arrowleft" },
  { id: "frameFwd", label: "Andar 1 quadro pra frente (Shift = 10)", group: "Reprodução", def: "arrowright" },
  { id: "goHome", label: "Ir pro começo da timeline", group: "Reprodução", def: "home" },
  { id: "goEnd", label: "Ir pro fim do conteúdo", group: "Reprodução", def: "end" },
  // Fase 3: shuttle J/K/L (padrão profissional) — J era "juntar clipes",
  // que foi pra Shift+G; o load() migra overrides antigos dessas teclas
  { id: "shuttleBack", label: "Voltar rápido (J: 1×→2×→4×→8× pra trás)", group: "Reprodução", def: "j" },
  { id: "shuttleStop", label: "Parar (K do shuttle)", group: "Reprodução", def: "k" },
  { id: "shuttleFwd", label: "Avançar rápido (L: 1×→2×→4×→8×)", group: "Reprodução", def: "l" },

  // ---- Edição ----
  { id: "split", label: "Cortar (dividir) o clipe na agulha", group: "Edição", def: "s" },
  { id: "delete", label: "Apagar selecionado (clipe ou mídia)", group: "Edição", def: "delete" },
  { id: "deleteClose", label: "Apagar e fechar espaço (Ripple Delete)", group: "Edição", def: "shift+delete" },
  { id: "selectAll", label: "Selecionar todas as cenas (vídeo e áudio)", group: "Edição", def: "ctrl+a" },
  { id: "deselect", label: "Desselecionar tudo", group: "Edição", def: "escape" },
  { id: "copy", label: "Copiar clipe / mídia", group: "Edição", def: "ctrl+c" },
  { id: "cut", label: "Recortar clipe / mídia (copia e apaga)", group: "Edição", def: "ctrl+x" },
  { id: "paste", label: "Colar na posição da agulha / pasta", group: "Edição", def: "ctrl+v" },
  { id: "duplicate", label: "Duplicar clipe", group: "Edição", def: "ctrl+d" },
  { id: "mute", label: "Silenciar / ativar som do clipe", group: "Edição", def: "m" },
  { id: "closeGap", label: "Fechar espaço antes do clipe (encostar)", group: "Edição", def: "g" },
  { id: "closeAllGaps", label: "Juntar todos os clipes da faixa", group: "Edição", def: "shift+g" },
  { id: "broom", label: "Vassoura: apagar áudios sem som", group: "Edição", def: "b" },
  { id: "undo", label: "Desfazer última alteração", group: "Edição", def: "ctrl+z" },
  { id: "redo", label: "Refazer alteração", group: "Edição", def: "ctrl+shift+z" },

  // ---- Projeto & Ferramentas ----
  { id: "snapToggle", label: "Ativar / desativar ímã (Snap)", group: "Timeline", def: "n" },
  { id: "save", label: "Salvar projeto agora", group: "Projeto", def: "ctrl+s" },
  { id: "export", label: "Abrir exportação", group: "Projeto", def: "ctrl+e" },
  { id: "silence", label: "Detector de silêncio", group: "Projeto", def: "ctrl+shift+k" },
  // Fase 3: Ctrl+K virou a paleta de comandos (padrão universal); o
  // detector de silêncio foi pra Ctrl+Shift+K e continua na paleta
  { id: "commandPalette", label: "Paleta de comandos (buscar qualquer função)", group: "Projeto", def: "ctrl+k" },
  { id: "help", label: "Ajuda / todos os comandos", group: "Projeto", def: "?" },
  { id: "settings", label: "Abrir configurações", group: "Projeto", def: "ctrl+," },

  // ---- referência do mouse (não rebindáveis) ----
  { id: "marqueeSelect", label: "Seleção por retângulo: clicar e arrastar no vazio da timeline", group: "Timeline", def: "arrastar mouse", fixed: true },
  { id: "autoScroll", label: "Rolagem automática: segurar arrastando perto das bordas", group: "Timeline", def: "arrastar na borda", fixed: true },
  { id: "dragPreview", label: "Arrastar clipe selecionado na tela (mover)", group: "Preview", def: "arrastar", fixed: true },
  { id: "scaleRotate", label: "Cantos da moldura na tela: tamanho · alça de cima: girar", group: "Preview", def: "arrastar", fixed: true },
  { id: "wheelZoom", label: "Zoom da timeline no ponteiro", group: "Timeline", def: "ctrl + roda", fixed: true },
  { id: "trim", label: "Arrastar a beirada do clipe (aparar)", group: "Timeline", def: "arrastar", fixed: true },
  { id: "dropMedia", label: "Arrastar mídia do painel pra timeline (com ímã no início)", group: "Timeline", def: "arrastar", fixed: true },
  { id: "contextMenu", label: "Menu de opções do clipe/faixa", group: "Timeline", def: "botão direito", fixed: true },
  { id: "batchMode", label: "Modo seleção: duplo clique no clipe ativa; clique marca/desmarca", group: "Timeline", def: "duplo clique", fixed: true },
  { id: "batchExit", label: "Sair do modo seleção (e desselecionar tudo)", group: "Timeline", def: "escape", fixed: true },
  { id: "shiftFrames", label: "Shift + ← → : pula 10 quadros de uma vez", group: "Reprodução", def: "shift + setas", fixed: true },
];

const LS_KEY = "galaxycut_shortcuts_v1";
/** grafia antiga (pré-v9) — só lida, pra não perder os atalhos salvos de quem já usava */
const LEGACY_KEY = "galaxiacut_shortcuts_v1";
/** combos alternativos que executam a mesma ação (sempre combo → combo) */
const ALIASES: Record<string, string> = {
  backspace: "delete",
  "shift+backspace": "shift+delete",
  "ctrl+y": "ctrl+shift+z",
  c: "s",
};

type ComboMap = Record<string, string>; // actionId -> combo ("" = sem tecla)

function load(): ComboMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(LS_KEY) ?? localStorage.getItem(LEGACY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: ComboMap = {};
    for (const d of SHORTCUT_DEFS) {
      const v = parsed[d.id];
      if (typeof v === "string") out[d.id] = v;
    }
    // Fase 3: Ctrl+K e J mudaram de dono (paleta/shuttle). Override salvo
    // com o valor que era o PADRÃO antigo é resíduo, não escolha — solta
    // pra tecla nova funcionar; quem redefiniu de verdade mantém.
    if (out.silence === "ctrl+k") delete out.silence;
    if (out.closeAllGaps === "j") delete out.closeAllGaps;
    return out;
  } catch {
    return {};
  }
}

function persist(m: ComboMap) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(m));
  } catch {
    /* noop */
  }
}

/** Normaliza um evento de teclado em combo: "ctrl+shift+z", "space", "delete"… */
export function comboFromEvent(e: KeyboardEvent): string {
  const mod = e.ctrlKey || e.metaKey;
  let k = e.key.toLowerCase();
  if (k === " ") k = "space";
  if (k === "esc") k = "escape";
  if (k === "+") k = "+";
  const parts: string[] = [];
  if (mod) parts.push("ctrl");
  if (e.altKey) parts.push("alt");
  // M-13: Shift+letra é combo próprio (shift+s) — não dispara a ação da
  // letra pura. Símbolo já vem shiftado no e.key (!, @…), sem prefixo.
  if (e.shiftKey && (k.length > 1 || mod || e.altKey || /^[a-z]$/.test(k))) parts.push("shift");
  parts.push(k);
  return parts.join("+");
}

const PRETTY: Record<string, string> = {
  space: "Espaço",
  escape: "Esc",
  delete: "Delete",
  backspace: "Backspace",
  arrowleft: "←",
  arrowright: "→",
  arrowup: "↑",
  arrowdown: "↓",
  home: "Home",
  end: "End",
  ctrl: "Ctrl",
  alt: "Alt",
  shift: "Shift",
};

/** Combo bonito pra mostrar na tela: "Ctrl + Shift + Z". */
export function comboLabel(combo: string): string {
  if (!combo) return "—";
  return combo
    .split("+")
    .map((p) => (PRETTY[p] ?? p.toUpperCase()))
    .join(" + ");
}

interface ShortcutState {
  combos: ComboMap; // só os overrides salvos
  get: (id: string) => string; // combo efetivo (override ou padrão)
  /** redefine uma ação; devolve o nome da ação que perdeu a tecla (conflito) ou null */
  setCombo: (id: string, combo: string) => string | null;
  resetAction: (id: string) => void;
  resetAll: () => void;
}

export const useShortcuts = create<ShortcutState>((set, get) => ({
  combos: load(),
  get: (id) => {
    const def = SHORTCUT_DEFS.find((d) => d.id === id);
    return get().combos[id] ?? def?.def ?? "";
  },
  setCombo: (id, combo) => {
    const combos = { ...get().combos };
    // conflito: tira a tecla de quem já usava
    let conflict: string | null = null;
    for (const d of SHORTCUT_DEFS) {
      if (d.fixed || d.id === id) continue;
      const cur = combos[d.id] ?? d.def;
      if (cur && cur === combo) {
        conflict = d.label;
        combos[d.id] = ""; // desvincula a outra ação
      }
    }
    combos[id] = combo;
    persist(combos);
    set({ combos });
    return conflict;
  },
  resetAction: (id) => {
    const combos = { ...get().combos };
    delete combos[id];
    persist(combos);
    set({ combos });
  },
  resetAll: () => {
    persist({});
    set({ combos: {} });
  },
}));

/** Qual ação esse evento dispara? (considera overrides + apelidos) */
export function actionForEvent(e: KeyboardEvent): string | null {
  const combo = comboFromEvent(e);
  const st = useShortcuts.getState();
  const map = st.combos;
  const findByCombo = (target: string) => {
    for (const d of SHORTCUT_DEFS) {
      if (d.fixed) continue;
      const cur = map[d.id] ?? d.def;
      if (cur && cur === target) return d.id;
    }
    return null;
  };
  // M-13: tecla redefinida pelo dono vence o alias fixo (c→s só vale se
  // ninguém usa o "c" de verdade)
  const direct = findByCombo(combo);
  if (direct) return direct;
  const aliased = ALIASES[combo] ?? combo;
  if (aliased !== combo) {
    const viaAlias = findByCombo(aliased);
    if (viaAlias) return viaAlias;
  }
  // shift+seta continua andando 10 quadros mesmo com shift no combo
  // (só setas — Shift+letra NÃO cai na ação da letra pura, M-13)
  const bare = /^shift\+arrow/.test(aliased) ? aliased.replace(/^shift\+/, "") : aliased;
  if (bare !== aliased) {
    for (const d of SHORTCUT_DEFS) {
      if (d.fixed) continue;
      const cur = map[d.id] ?? d.def;
      if (cur && cur === bare) return d.id;
    }
  }
  return null;
}

/** Hook: combo atual de uma ação já formatadinho ("Ctrl + Shift + Z"). */
export function useComboLabel(id: string): string {
  const combos = useShortcuts((s) => s.combos);
  const def = SHORTCUT_DEFS.find((d) => d.id === id);
  return comboLabel(combos[id] ?? def?.def ?? "");
}
