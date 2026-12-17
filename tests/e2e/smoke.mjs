#!/usr/bin/env node
/* global document, getComputedStyle, innerWidth, innerHeight, matchMedia, localStorage, sessionStorage */
/**
 * GalaxyCut — smoke e2e de UI + auditoria de acessibilidade MEDIDA, sem
 * dependência nova.
 *
 * Driver preferido: Playwright, SE `playwright`/`playwright-core` já estiver
 * resolvível no repo (ou apontado por E2E_PLAYWRIGHT_PATH). Caso contrário
 * usa o Chromium já instalado na máquina via CDP puro (WebSocket/fetch do
 * Node >= 22) — nenhum pacote é instalado por este script. Os dois drivers
 * expõem a mesma interface: goto/evaluate/click/press( teclado, incl.
 * Shift+Tab)/screenshot, e emulação de `prefers-reduced-motion`.
 *
 * Uso:
 *   node tests/e2e/smoke.mjs
 *   npm run e2e
 *   E2E_OUT_DIR=/caminho/screenshots node tests/e2e/smoke.mjs
 *   E2E_BASE_URL=http://127.0.0.1:3000 node tests/e2e/smoke.mjs  # servidor já no ar
 *   E2E_VIEWPORTS=390x844,1366x768,320x568,390x844-reduced node tests/e2e/smoke.mjs
 *   E2E_VIEWPORTS=reduced node tests/e2e/smoke.mjs   # alias do passe reduced-motion
 *   E2E_DRIVER=cdp|playwright node tests/e2e/smoke.mjs
 *   CHROME_PATH=/caminho/chrome node tests/e2e/smoke.mjs
 *
 * Sem E2E_BASE_URL, sobe `next dev` local (node_modules/.bin/next) numa porta
 * livre de teste e derruba no fim. Não edita src/ nem package.json.
 *
 * Passes (viewport): 390x844, 844x390, 768x1024, 1366x768, 320x568 e
 * 390x844-reduced (prefers-reduced-motion: reduce emulado nos dois drivers;
 * nos demais emula no-preference p/ determinismo).
 *
 * Por passe:
 *  1) Fluxo de mouse: intro -> clique REAL no [data-skip] -> home ->
 *     Nova edição -> Criar edição -> Export/Exportar visível dentro do
 *     viewport e único. Em CADA tela (intro/home/diálogo/editor) roda a
 *     auditoria medida abaixo + screenshot.
 *  2) Fluxo de teclado (storage limpo + reload): Tab até o Skip -> Enter ->
 *     Tab até Nova edição -> Enter -> Tab dentro do diálogo até Criar
 *     edição -> Enter -> Tab no editor até Exportar -> Shift+Tab. Mede
 *     nº de Tabs, elementos distintos, sem nome, sem indicador de foco,
 *     fora do viewport, foco dentro do diálogo e se o alvo tem
 *     :focus-visible com indicador (outline/box-shadow/caret de texto).
 *
 * Auditoria medida por tela (exprAudit, tudo contado no DOM real):
 *  - lang do <html> (gate: pt/pt-BR, a seed é pt-BR);
 *  - nome acessível aproximado de todo interativo visível (aria-label >
 *    aria-labelledby > <label> > alt/value > texto+alt de img >
 *    placeholder > title): sem nome e "só title" REPROVAM (gate);
 *  - alvos de toque dos interativos que cruzam o viewport: contagem
 *    <24px (WCAG 2.5.8 AA) e <44px (2.5.5 AAA), link inline em texto é
 *    isento e contado à parte. Baseline: só vira gate quando passa limpo
 *    (0 abaixo de 24), senão reporta os números sem reprovar;
 *  - contraste WCAG amostrado do texto visível que cruza o viewport
 *    (cor efetiva vs fundo efetivo composto dos ancestrais; 4.5:1, ou 3:1
 *    p/ texto grande). O que não dá pra medir com honestidade — fundo com
 *    imagem/gradiente, opacity/filter/blend na cadeia, texto recortado por
 *    background-clip, sem fundo opaco, cor não parseável — cai no balde
 *    "indeterminado" com o motivo contado, nunca vira passe nem falha.
 *    Baseline: só vira gate quando passa limpo (0 falhas determinadas);
 *  - overflow horizontal: scrollWidth > innerWidth OU elemento visível
 *    cruzando a borda sem ancestral overflow hidden/clip REPROVA (gate);
 *    elemento totalmente fora da tela (drawer fechado) é contado à parte.
 *  - reduced-motion (passe -reduced): gate em home/editor =
 *    matchMedia(reduce) ativo E 0 animações infinitas rodando (spinner de
 *    loading role=status/animate-spin é isento e contado à parte) E 0
 *    transições >50ms amostradas. Intro só reporta (coreografia finita).
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT_DIR = resolve(process.env.E2E_OUT_DIR || join(ROOT, "tests/e2e/artifacts"));
const PORT = Number(process.env.E2E_PORT || 3217);
const ALL_VIEWPORTS = [
  { name: "390x844", width: 390, height: 844, mobile: true },
  { name: "844x390", width: 844, height: 390, mobile: true },
  { name: "768x1024", width: 768, height: 1024, mobile: true },
  { name: "600x960", width: 600, height: 960, mobile: true },
  { name: "540x960", width: 540, height: 960, mobile: true },
  { name: "480x800", width: 480, height: 800, mobile: true },
  { name: "1024x768", width: 1024, height: 768, mobile: true },
  { name: "1366x768", width: 1366, height: 768, mobile: false },
  { name: "320x568", width: 320, height: 568, mobile: true },
  { name: "390x844-reduced", width: 390, height: 844, mobile: true, reducedMotion: true },
];
const wanted = (process.env.E2E_VIEWPORTS || "").split(",").map((s) => s.trim()).filter(Boolean);
const VIEWPORTS = wanted.length
  ? ALL_VIEWPORTS.filter((v) => wanted.includes(v.name) || (v.reducedMotion && wanted.includes("reduced")))
  : ALL_VIEWPORTS;
if (!VIEWPORTS.length) throw new Error(`E2E_VIEWPORTS inválido: ${process.env.E2E_VIEWPORTS}`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- chromium
function findChromium() {
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  if (process.env.CHROMIUM_PATH) candidates.push(process.env.CHROMIUM_PATH);
  // cache do Playwright (browser já baixado, mesmo sem o pacote npm no repo)
  for (const base of [join(homedir(), ".cache/ms-playwright"), "/root/.cache/ms-playwright", "/ms-playwright"]) {
    if (!existsSync(base)) continue;
    const dirs = readdirSync(base).sort().reverse();
    for (const dir of dirs) candidates.push(join(base, dir, "chrome-linux64/chrome"), join(base, dir, "chrome-linux/chrome"));
    for (const dir of dirs) candidates.push(join(base, dir, "chrome-headless-shell-linux64/chrome-headless-shell"));
  }
  candidates.push("/opt/meta-chromium/chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable");
  for (const c of candidates) if (c && existsSync(c)) return c;
  for (const name of ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable", "chrome"]) {
    const r = spawnSync("which", [name], { encoding: "utf8" });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
}
const CHROME = findChromium();
const CHROME_VERSION = CHROME
  ? (spawnSync(CHROME, ["--version"], { encoding: "utf8", timeout: 10000 }).stdout || "").trim()
  : "";

// ------------------------------------------------- playwright (se já houver)
async function loadPlaywright() {
  const tries = [];
  if (process.env.E2E_PLAYWRIGHT_PATH) tries.push(process.env.E2E_PLAYWRIGHT_PATH);
  tries.push("playwright", "playwright-core");
  for (const t of tries) {
    try {
      const mod = await import(t.startsWith("/") ? pathToFileURL(t).href : t);
      if (mod.chromium) return { mod, from: t };
    } catch { /* segue pro próximo / CDP */ }
  }
  return null;
}

// ------------------------------------------------------------------- seed
// Antes de qualquer script da página: pt-BR, onboarding feito, intro SEM som
// (sem portão de clique por autoplay; o Skip continua sendo o caminho real),
// sem checagem de atualização (rede) e sem tour guiado/tutorial sobre o
// editor (guidedShortDone + galaxycut_tutorial_v1 completed).
const SEED = `(() => { try {
  localStorage.setItem("galaxycut_lang_v1", "pt");
  localStorage.setItem("galaxycut_settings_v1", JSON.stringify({
    onboarded: true, introSound: false, autoUpdateCheck: false, guidedShortDone: true,
  }));
  localStorage.setItem("galaxycut_tutorial_v1", JSON.stringify({
    v: 1, status: "completed", stepIndex: 0, updatedAt: 0,
  }));
} catch (e) {} })();`;

// ------------------------------------------------------- helpers na página
// Funções serializadas com .toString() e executadas no browser: precisam ser
// autossuficientes (sem closure sobre o Node). __pageHelpers devolve o kit
// compartilhado; cada expressão recebe (H, ...args).
function __pageHelpers() {
  const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const vis = (el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.display !== "none" &&
      cs.visibility !== "hidden" && cs.visibility !== "collapse" && Number(cs.opacity) > 0;
  };
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    const round = (n) => Math.round(n * 10) / 10;
    return { x: round(r.x), y: round(r.y), width: round(r.width), height: round(r.height),
      left: round(r.left), top: round(r.top), right: round(r.right), bottom: round(r.bottom),
      cx: round(r.left + r.width / 2), cy: round(r.top + r.height / 2) };
  };
  const inViewport = (r) => r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  const intersectsViewport = (r) => r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight;
  const ariaHidden = (el) => !!(el.closest && el.closest("[aria-hidden='true']"));
  // Texto que contribui p/ nome: pula aria-hidden/script/style, soma alt de
  // img, <title> de svg e aria-label de descendente (sem descer nele).
  const textOf = (el) => {
    let out = "";
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) { out += " " + child.textContent; continue; }
        if (child.nodeType !== 1) continue;
        const tag = child.tagName.toLowerCase();
        if (tag === "script" || tag === "style" || tag === "noscript") continue;
        if (child.getAttribute && child.getAttribute("aria-hidden") === "true") continue;
        if (tag === "img") { out += " " + (child.getAttribute("alt") || ""); continue; }
        if (tag === "svg") {
          const t = child.querySelector("title");
          if (t) out += " " + t.textContent;
          continue;
        }
        const label = child.getAttribute && child.getAttribute("aria-label");
        if (label && norm(label)) { out += " " + label; continue; }
        walk(child);
      }
    };
    walk(el);
    return norm(out);
  };
  // Nome acessível aproximado + fonte. Ordem: aria-label > labelledby >
  // label > alt/value > texto > placeholder > title (title = último recurso,
  // sinalizado p/ o gate de "só title").
  const accName = (el) => {
    const ariaLabel = norm(el.getAttribute && el.getAttribute("aria-label"));
    if (ariaLabel) return { name: ariaLabel, source: "aria-label" };
    const labelledby = el.getAttribute && el.getAttribute("aria-labelledby");
    if (labelledby) {
      const parts = labelledby.split(/\s+/).filter(Boolean).map((id) => {
        const ref = document.getElementById(id);
        return ref ? norm(ref.getAttribute("aria-label")) || textOf(ref) : "";
      }).filter(Boolean);
      if (parts.length) return { name: norm(parts.join(" ")), source: "aria-labelledby" };
    }
    const tag = el.tagName.toLowerCase();
    if (tag === "input" || tag === "select" || tag === "textarea") {
      const labels = el.labels ? [...el.labels] : [];
      if (el.id) {
        const forLabel = document.querySelector("label[for='" + CSS.escape(el.id) + "']");
        if (forLabel && !labels.includes(forLabel)) labels.push(forLabel);
      }
      const labelText = norm(labels.map((l) => textOf(l)).filter(Boolean).join(" "));
      if (labelText) return { name: labelText, source: "label" };
      if (tag === "input" && (el.type === "image") && norm(el.getAttribute("alt")))
        return { name: norm(el.getAttribute("alt")), source: "alt" };
      if (tag === "input" && ["submit", "reset", "button"].includes(el.type) && norm(el.value))
        return { name: norm(el.value), source: "value" };
    }
    if (tag === "img" && norm(el.getAttribute("alt")))
      return { name: norm(el.getAttribute("alt")), source: "alt" };
    if (tag !== "input" && tag !== "select" && tag !== "textarea") {
      const text = textOf(el);
      if (text) return { name: text, source: "text" };
    }
    const placeholder = norm(el.getAttribute && el.getAttribute("placeholder"));
    if (placeholder) return { name: placeholder, source: "placeholder" };
    const title = norm(el.getAttribute && el.getAttribute("title"));
    if (title) return { name: title, source: "title" };
    return { name: "", source: "none" };
  };
  const describe = (el) => {
    const { name, source } = accName(el);
    const r = rect(el);
    return {
      tag: el.tagName.toLowerCase(),
      role: (el.getAttribute && el.getAttribute("role")) || "",
      type: el.getAttribute && el.getAttribute("type") || "",
      id: el.id || "",
      cls: String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className || "").slice(0, 80),
      name: name.slice(0, 80), nameSource: source,
      text: norm(el.textContent).slice(0, 60),
      rect: r, inViewport: inViewport(r), intersectsViewport: intersectsViewport(r),
      disabled: !!(el.disabled || (el.getAttribute && el.getAttribute("aria-disabled") === "true")),
      isSkip: !!(el.hasAttribute && el.hasAttribute("data-skip")),
      inDialog: !!(el.closest && el.closest("[role='dialog'], [aria-modal='true']")),
    };
  };
  const buttonsByText = (texts) => [...document.querySelectorAll("button, [role=button], a")]
    .filter((el) => texts.includes(norm(el.textContent)));
  const INTERACTIVE = "button, a[href], input, select, textarea, summary, " +
    "[role='button'], [role='link'], [role='checkbox'], [role='radio'], [role='switch'], " +
    "[role='slider'], [role='tab'], [role='menuitem'], [role='option'], [role='combobox'], " +
    "[contenteditable='true'], [tabindex]:not([tabindex='-1'])";
  const interactive = () => [...new Set(document.querySelectorAll(INTERACTIVE))]
    .filter((el) => vis(el) && !ariaHidden(el) &&
      !["presentation", "none"].includes(el.getAttribute("role") || "") &&
      !(el.tagName === "INPUT" && el.type === "hidden"));
  return { norm, vis, rect, inViewport, intersectsViewport, ariaHidden, textOf, accName, describe, buttonsByText, interactive };
}
const pageExpr = (fn, ...args) =>
  `(() => { const H = (${__pageHelpers.toString()})(); return (${fn.toString()})(H, ...${JSON.stringify(args)}); })()`;

const exprSkip = pageExpr((H) => {
  const el = document.querySelector("[data-skip]");
  return el && H.vis(el) ? { text: H.norm(el.textContent), rect: H.rect(el), inViewport: H.inViewport(H.rect(el)) } : null;
});
const exprIntroGone = `(() => !document.querySelector("[data-skip]"))()`;
const exprButton = (texts) => pageExpr((H, wanted) => {
  const els = H.buttonsByText(wanted).filter(H.vis);
  return els.length ? { count: els.length, text: H.norm(els[0].textContent), rect: H.rect(els[0]),
    inViewport: H.inViewport(H.rect(els[0])),
    all: els.map((e) => ({ text: H.norm(e.textContent), rect: H.rect(e), inViewport: H.inViewport(H.rect(e)) })) } : null;
}, texts);

// Foco atual medido: quem é, :focus-visible?, indicador visível de verdade
// (outline com largura, box-shadow de ring, ou caret em campo de texto).
const exprFocus = pageExpr((H) => {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement)
    return { focused: false, tag: el ? el.tagName.toLowerCase() : "", isFocusGuard: false, isDevPortal: false };
  const cs = getComputedStyle(el);
  const indicatorKinds = [];
  if (!["none", "hidden"].includes(cs.outlineStyle) && parseFloat(cs.outlineWidth) > 0) indicatorKinds.push("outline");
  if (cs.boxShadow && cs.boxShadow !== "none") indicatorKinds.push("box-shadow");
  const tag = el.tagName.toLowerCase();
  const textField = tag === "textarea" || el.isContentEditable ||
    (tag === "input" && !["checkbox", "radio", "range", "button", "submit", "reset", "file", "color"].includes(el.type));
  if (textField) indicatorKinds.push("text-caret");
  let focusVisible = false;
  try { focusVisible = el.matches(":focus-visible"); } catch { /* seletor antigo */ }
  return {
    focused: true, ...H.describe(el), focusVisible,
    indicator: indicatorKinds.length > 0, indicatorKinds,
    outline: cs.outlineStyle + " " + cs.outlineWidth,
    isFocusGuard: !!(el.hasAttribute && el.hasAttribute("data-radix-focus-guard")),
    // overlay de dev do Next (só existe em next dev, não é o app): a trilha
    // de teclado conta a parada à parte em vez de reprovar o app por ela
    isDevPortal: el.tagName.toLowerCase() === "nextjs-portal",
  };
});

// Movimento medido: media query emulada + animações reais rodando.
const exprMotion = pageExpr((H) => {
  const animations = document.getAnimations ? document.getAnimations({ subtree: true }) : [];
  const describeTarget = (a) => {
    const t = a.effect && a.effect.target;
    if (!t || !t.tagName) return { tag: "?", cls: "", label: "", exempt: false };
    const cls = String(t.className && t.className.baseVal !== undefined ? t.className.baseVal : t.className || "");
    const label = H.norm(t.getAttribute && (t.getAttribute("aria-label") || "")) ||
      H.norm(t.closest && t.closest("[role='status']") ? "status" : "");
    const exempt = cls.includes("animate-spin") || !!(t.closest && t.closest("[role='status']")) ||
      /carreg|loading/i.test(label);
    return { tag: t.tagName.toLowerCase(), cls: cls.slice(0, 60), label: label.slice(0, 40),
      animationName: a.animationName || a.id || "", exempt };
  };
  const running = animations.filter((a) => a.playState === "running");
  const infinite = running.filter((a) => {
    try { return a.effect.getTiming().iterations === Infinity; } catch { return false; }
  }).map(describeTarget);
  let longestFiniteMs = 0;
  for (const a of running) {
    try {
      const t = a.effect.getTiming();
      if (t.iterations !== Infinity && typeof t.duration === "number")
        longestFiniteMs = Math.max(longestFiniteMs, t.duration);
    } catch { /* timing opaco */ }
  }
  // transições amostradas nos visíveis (reduced-motion da casa zera p/ 0.01ms)
  let transitionSampled = 0, transitionsOver50ms = 0, maxTransitionMs = 0;
  for (const el of document.querySelectorAll("body *")) {
    if (transitionSampled >= 600) break;
    if (!H.vis(el) || (el.closest && el.closest("nextjs-portal"))) continue;
    transitionSampled++;
    const durations = getComputedStyle(el).transitionDuration.split(",").map((d) => {
      const v = parseFloat(d);
      return d.trim().endsWith("ms") ? v : v * 1000;
    }).filter((v) => Number.isFinite(v));
    const max = durations.length ? Math.max(...durations) : 0;
    maxTransitionMs = Math.max(maxTransitionMs, max);
    if (max > 50) transitionsOver50ms++;
  }
  return {
    matchReduce: matchMedia("(prefers-reduced-motion: reduce)").matches,
    matchNoPreference: matchMedia("(prefers-reduced-motion: no-preference)").matches,
    animationsTotal: animations.length, running: running.length,
    runningInfinite: infinite.length,
    runningInfiniteNonExempt: infinite.filter((i) => !i.exempt).length,
    exemptInfinite: infinite.filter((i) => i.exempt).length,
    infiniteList: infinite.slice(0, 10),
    longestFiniteMs: Math.round(longestFiniteMs),
    transitionSampled, transitionsOver50ms, maxTransitionMs: Math.round(maxTransitionMs * 100) / 100,
  };
});

// Auditoria de acessibilidade medida de uma tela. Ver cabeçalho do arquivo
// p/ o que é gate (lang/nomes/overflow) e o que é baseline (alvos/contraste).
const exprAudit = (screen) => pageExpr((H, screenName) => {
  // ---- cor: parse do computed style (rgb/hsl/oklch/lab/lch/color(srgb)/hex)
  const clamp255 = (v) => Math.max(0, Math.min(255, v));
  const gamma = (c) => { // linear -> sRGB 0..255
    const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(Math.max(c, 0), 1 / 2.4) - 0.055;
    return clamp255(v * 255);
  };
  const oklabToRgb = (L, a, b, alpha) => {
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
    const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
    const s = Math.pow(L - 0.0894841775 * a - 1.2914855480 * b, 3);
    return { r: gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      g: gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      b: gamma(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s), a: alpha };
  };
  const labToRgb = (L, a, b, alpha) => { // CIE Lab D50 -> XYZ D50 -> D65 -> linear sRGB
    const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
    const f = (t) => (Math.pow(t, 3) > 0.008856 ? Math.pow(t, 3) : (116 * t - 16) / 903.3);
    const X = f(fx) * 0.96422, Y = L > 903.3 * 0.008856 ? Math.pow(fy, 3) : L / 903.3, Z = f(fz) * 0.82521;
    const X65 = 0.9555766 * X - 0.0230393 * Y + 0.0631636 * Z;
    const Y65 = -0.0282895 * X + 1.0099416 * Y + 0.0210077 * Z;
    const Z65 = 0.0122982 * X - 0.0204830 * Y + 1.3299098 * Z;
    return { r: gamma(3.2404542 * X65 - 1.5371385 * Y65 - 0.4985314 * Z65),
      g: gamma(-0.9692660 * X65 + 1.8760108 * Y65 + 0.0415560 * Z65),
      b: gamma(0.0556434 * X65 - 0.2040259 * Y65 + 1.0572252 * Z65), a: alpha };
  };
  const parseColor = (str) => {
    if (!str) return null;
    const s = String(str).trim().toLowerCase();
    if (s === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    const nums = (body) => body.replace(/\//g, " ").split(/[\s,]+/).filter(Boolean)
      .map((p) => p.endsWith("%") ? parseFloat(p) / 100 : parseFloat(p));
    let m = s.match(/^rgba?\((.+)\)$/);
    if (m) {
      const raw = m[1].replace(/\//g, " ").split(/[\s,]+/).filter(Boolean);
      const ch = raw.slice(0, 3).map((p) => p.endsWith("%") ? parseFloat(p) * 2.55 : parseFloat(p));
      const a = raw[3] === undefined ? 1 : (raw[3].endsWith("%") ? parseFloat(raw[3]) / 100 : parseFloat(raw[3]));
      return ch.every(Number.isFinite) ? { r: ch[0], g: ch[1], b: ch[2], a } : null;
    }
    m = s.match(/^hsla?\((.+)\)$/);
    if (m) {
      const raw = m[1].replace(/\//g, " ").split(/[\s,]+/).filter(Boolean);
      const h = ((parseFloat(raw[0]) % 360) + 360) % 360 / 360;
      const sat = parseFloat(raw[1]) / 100, lig = parseFloat(raw[2]) / 100;
      const a = raw[3] === undefined ? 1 : parseFloat(raw[3]);
      const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat, p = 2 * lig - q;
      const hue = (t) => { t = ((t % 1) + 1) % 1;
        return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
      return { r: hue(h + 1 / 3) * 255, g: hue(h) * 255, b: hue(h - 1 / 3) * 255, a };
    }
    m = s.match(/^oklch\((.+)\)$/);
    if (m) {
      const [L, C, hueDeg, a] = nums(m[1]);
      const rad = (hueDeg || 0) * Math.PI / 180;
      return oklabToRgb(L, C * Math.cos(rad), C * Math.sin(rad), a === undefined ? 1 : a);
    }
    m = s.match(/^oklab\((.+)\)$/);
    if (m) { const [L, a, b, alpha] = nums(m[1]); return oklabToRgb(L, a, b, alpha === undefined ? 1 : alpha); }
    m = s.match(/^lch\((.+)\)$/);
    if (m) {
      const raw = m[1].replace(/\//g, " ").split(/[\s,]+/).filter(Boolean);
      const L = parseFloat(raw[0]), C = parseFloat(raw[1]), rad = parseFloat(raw[2]) * Math.PI / 180;
      const a = raw[3] === undefined ? 1 : parseFloat(raw[3]);
      return labToRgb(L, C * Math.cos(rad), C * Math.sin(rad), a);
    }
    m = s.match(/^lab\((.+)\)$/);
    if (m) {
      const raw = m[1].replace(/\//g, " ").split(/[\s,]+/).filter(Boolean);
      return labToRgb(parseFloat(raw[0]), parseFloat(raw[1]), parseFloat(raw[2]),
        raw[3] === undefined ? 1 : parseFloat(raw[3]));
    }
    m = s.match(/^color\(srgb\s+(.+)\)$/);
    if (m) { const [r, g, b, a] = nums(m[1]);
      return { r: clamp255(r * 255), g: clamp255(g * 255), b: clamp255(b * 255), a: a === undefined ? 1 : a }; }
    m = s.match(/^#([0-9a-f]{3,8})$/);
    if (m) {
      let hex = m[1];
      if (hex.length === 3 || hex.length === 4) hex = [...hex].map((c) => c + c).join("");
      return { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16), a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1 };
    }
    return null;
  };
  const luminance = ({ r, g, b }) => {
    const lin = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const composite = (fg, bg) => ({ // fg (com alpha) sobre bg opaco
    r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1,
  });
  // Fundo efetivo: compõe background-color dos ancestrais até um opaco.
  // Imagem/gradiente, opacity/filter/blend na cadeia ou falta de fundo opaco
  // => indeterminado (não inventa contraste).
  const effectiveBg = (el) => {
    const layers = [];
    let node = el;
    while (node && node.nodeType === 1) {
      const cs = getComputedStyle(node);
      if (Number(cs.opacity) < 1) return { indeterminate: "opacity-na-cadeia" };
      if (cs.filter && cs.filter !== "none") return { indeterminate: "filter-na-cadeia" };
      if (cs.mixBlendMode && cs.mixBlendMode !== "normal") return { indeterminate: "blend-na-cadeia" };
      if (node !== el && cs.backdropFilter && cs.backdropFilter !== "none")
        return { indeterminate: "backdrop-filter" };
      if (cs.backgroundImage && cs.backgroundImage !== "none")
        return { indeterminate: node === el && /text/.test(cs.webkitBackgroundClip || "")
          ? "background-clip-text" : "fundo-imagem-gradiente" };
      const bg = parseColor(cs.backgroundColor);
      if (bg && bg.a > 0) {
        layers.push(bg);
        if (bg.a >= 0.999) {
          let result = layers[layers.length - 1];
          for (let i = layers.length - 2; i >= 0; i--) result = composite(layers[i], result);
          return { bg: result };
        }
      }
      if (node === document.documentElement) break;
      node = node.parentElement;
    }
    return { indeterminate: "sem-fundo-opaco" };
  };

  // ---- nomes acessíveis (gate) ----
  const interactives = H.interactive();
  const nameSources = {};
  const unnamed = [], titleOnly = [], placeholderOnly = [];
  for (const el of interactives) {
    const d = H.describe(el);
    nameSources[d.nameSource] = (nameSources[d.nameSource] || 0) + 1;
    if (!d.name) unnamed.push(d);
    else if (d.nameSource === "title") titleOnly.push(d);
    else if (d.nameSource === "placeholder") placeholderOnly.push(d);
  }

  // ---- alvos de toque (baseline; link inline em texto é isento) ----
  const targetEls = interactives.filter((el) => H.intersectsViewport(H.rect(el)));
  let exemptInline = 0, disabledTargets = 0;
  const measuredTargets = [];
  for (const el of targetEls) {
    const d = H.describe(el);
    if (d.disabled) { disabledTargets++; continue; }
    const cs = getComputedStyle(el);
    const parentText = el.parentElement ? H.norm(el.parentElement.textContent) : "";
    const inlineInText = d.tag === "a" && cs.display === "inline" &&
      parentText.length > H.norm(el.textContent).length + 2;
    if (inlineInText) { exemptInline++; continue; }
    measuredTargets.push({ ...d, minDim: Math.min(d.rect.width, d.rect.height) });
  }
  const under24 = measuredTargets.filter((t) => t.rect.width < 24 || t.rect.height < 24);
  const under44 = measuredTargets.filter((t) => t.rect.width < 44 || t.rect.height < 44);
  const worstTargets = [...under44].sort((a, b) => a.minDim - b.minDim || a.rect.width * a.rect.height - b.rect.width * b.rect.height)
    .slice(0, 15).map((t) => ({ name: t.name, tag: t.tag, role: t.role, width: t.rect.width, height: t.rect.height }));

  // ---- contraste amostrado (baseline + balde indeterminado) ----
  const CAP = 400;
  let candidates = 0, sampled = 0, pass = 0, excludedDisabled = 0;
  const fails = [], indeterminateReasons = {}, indeterminateExamples = [];
  let minRatio = null;
  for (const el of document.querySelectorAll("body *")) {
    const tag = el.tagName.toLowerCase();
    if (["script", "style", "noscript", "option", "svg", "canvas", "video", "img"].includes(tag)) continue;
    const directText = [...el.childNodes].some((n) => n.nodeType === 3 && H.norm(n.textContent));
    if (!directText || !H.vis(el) || H.ariaHidden(el) ||
        (el.closest && el.closest("nextjs-portal"))) continue;
    const r = H.rect(el);
    if (!H.intersectsViewport(r)) continue;
    candidates++;
    if (sampled >= CAP) continue;
    if (el.disabled || el.getAttribute("aria-disabled") === "true" ||
        (el.closest && el.closest("fieldset[disabled]"))) { excludedDisabled++; continue; }
    sampled++;
    const cs = getComputedStyle(el);
    const fontSize = parseFloat(cs.fontSize) || 0;
    const fontWeight = parseInt(cs.fontWeight, 10) || 400;
    const large = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
    const threshold = large ? 3 : 4.5;
    const text = H.norm(el.textContent).slice(0, 40);
    const markIndeterminate = (reason) => {
      indeterminateReasons[reason] = (indeterminateReasons[reason] || 0) + 1;
      if (indeterminateExamples.length < 8)
        indeterminateExamples.push({ text, tag, reason, fontSize, color: cs.color });
    };
    const fill = cs.webkitTextFillColor ? parseColor(cs.webkitTextFillColor) : null;
    if (fill && fill.a === 0) { markIndeterminate("text-fill-transparente"); continue; }
    const fgRaw = fill && fill.a > 0 ? fill : parseColor(cs.color);
    if (!fgRaw) { markIndeterminate("cor-nao-parseavel"); continue; }
    const bgResult = effectiveBg(el);
    if (bgResult.indeterminate) { markIndeterminate(bgResult.indeterminate); continue; }
    const fg = fgRaw.a < 1 ? composite(fgRaw, bgResult.bg) : fgRaw;
    const l1 = luminance(fg), l2 = luminance(bgResult.bg);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    minRatio = minRatio === null ? ratio : Math.min(minRatio, ratio);
    if (ratio + 0.005 >= threshold) pass++;
    else fails.push({ text, tag, ratio: Math.round(ratio * 100) / 100, threshold,
      fontSize, fontWeight, color: cs.color });
  }
  fails.sort((a, b) => a.ratio - b.ratio);
  const indeterminate = Object.values(indeterminateReasons).reduce((a, b) => a + b, 0);

  // ---- overflow horizontal (gate nos ofensores que cruzam a borda) ----
  const de = document.documentElement;
  const offenders = [];
  let fullyOffscreen = 0;
  const fullyOffscreenExamples = [];
  for (const el of document.querySelectorAll("body *")) {
    if (!H.vis(el) || H.ariaHidden(el) || (el.closest && el.closest("nextjs-portal"))) continue;
    if (getComputedStyle(el).pointerEvents === "none") continue;
    const r = el.getBoundingClientRect();
    if (!(r.right > innerWidth + 1 || r.left < -1)) continue;
    let clipped = false, p = el.parentElement;
    while (p && p !== document.body) {
      const o = getComputedStyle(p).overflowX;
      if (o === "hidden" || o === "clip") { clipped = true; break; }
      p = p.parentElement;
    }
    if (clipped) continue;
    const d = { tag: el.tagName.toLowerCase(),
      cls: String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className || "").slice(0, 80),
      text: H.norm(el.textContent).slice(0, 40),
      left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) };
    if (r.right <= 0 || r.left >= innerWidth) { // drawer fechado fora da tela
      fullyOffscreen++;
      if (fullyOffscreenExamples.length < 5) fullyOffscreenExamples.push(d);
    } else if (offenders.length < 12) offenders.push(d);
  }
  const docScrollWidth = de.scrollWidth, bodyScrollWidth = document.body ? document.body.scrollWidth : 0;

  return {
    screen: screenName,
    lang: de.getAttribute("lang") || "", dir: de.getAttribute("dir") || "",
    title: document.title || "",
    innerWidth, innerHeight,
    names: {
      interactive: interactives.length, sources: nameSources,
      unnamed: unnamed.length, unnamedList: unnamed.slice(0, 20),
      titleOnly: titleOnly.length, titleOnlyList: titleOnly.slice(0, 20),
      placeholderOnly: placeholderOnly.length,
    },
    targets: {
      inViewport: targetEls.length, measured: measuredTargets.length,
      exemptInline, disabled: disabledTargets,
      under24: under24.length, under44: under44.length, worst: worstTargets,
    },
    contrast: {
      candidates, sampled, truncated: candidates > sampled + excludedDisabled,
      pass, fail: fails.length, failList: fails.slice(0, 15),
      indeterminate, indeterminateReasons, indeterminateExamples,
      excludedDisabled, minRatio: minRatio === null ? null : Math.round(minRatio * 100) / 100,
    },
    overflow: {
      docScrollWidth, bodyScrollWidth, docClientWidth: de.clientWidth,
      horizontalOverflow: Math.max(docScrollWidth, bodyScrollWidth) > innerWidth + 1,
      offenders, fullyOffscreen, fullyOffscreenExamples,
    },
  };
}, screen);

// ------------------------------------------------------------------ drivers
// Interface comum: open/goto/evaluate/click/press/screenshot/errors/close.
// press aceita "Tab", "Shift+Tab", "Enter", "Escape", "Space", setas e
// caractere único. Reduced-motion é emulado ANTES do goto nos dois drivers.
class CdpDriver {
  constructor(vp) { this.vp = vp; this.id = 0; this.pending = new Map(); this.events = []; this.sessionId = null; }
  async open() {
    if (!CHROME) throw new Error("nenhum Chromium encontrado (defina CHROME_PATH)");
    this.profile = join(tmpdir(), `gc-e2e-${process.pid}-${this.vp.name}`);
    this.proc = spawn(CHROME, [
      "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage",
      "--hide-scrollbars", "--mute-audio", "--remote-debugging-port=0",
      `--user-data-dir=${this.profile}`, `--window-size=${this.vp.width},${this.vp.height}`, "about:blank",
    ], { stdio: ["ignore", "pipe", "pipe"] });
    const wsUrl = await new Promise((res, rej) => {
      let buf = "";
      const to = setTimeout(() => rej(new Error("timeout esperando DevTools do Chromium")), 30000);
      this.proc.stderr.on("data", (d) => {
        buf += d;
        const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
        if (m) { clearTimeout(to); res(m[1]); }
      });
      this.proc.on("exit", (c) => { clearTimeout(to); rej(new Error(`Chromium saiu (${c}): ${buf.slice(-500)}`)); });
    });
    this.ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id); this.pending.delete(msg.id);
        if (msg.error) rej(new Error(`${msg.error.message} (${msg.error.code})`)); else res(msg.result);
      } else if (msg.method) this.events.push(msg);
    };
    const { targetInfos } = await this.send("Target.getTargets");
    const page = targetInfos.find((t) => t.type === "page");
    const { sessionId } = await this.send("Target.attachToTarget", { targetId: page.targetId, flatten: true });
    this.sessionId = sessionId;
    await this.send("Page.enable"); await this.send("Runtime.enable"); await this.send("Log.enable").catch(() => {});
    await this.send("Emulation.setDeviceMetricsOverride", {
      width: this.vp.width, height: this.vp.height, deviceScaleFactor: 1, mobile: this.vp.mobile,
    });
    if (this.vp.mobile) await this.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }).catch(() => {});
    await this.send("Emulation.setEmulatedMedia", {
      media: "",
      features: [{ name: "prefers-reduced-motion", value: this.vp.reducedMotion ? "reduce" : "no-preference" }],
    });
    await this.send("Page.addScriptToEvaluateOnNewDocument", { source: SEED });
  }
  send(method, params = {}) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (this.sessionId && !method.startsWith("Target.")) payload.sessionId = this.sessionId;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify(payload));
      setTimeout(() => { if (this.pending.delete(id)) rej(new Error(`CDP timeout: ${method}`)); }, 60000);
    });
  }
  async goto(url) { await this.send("Page.navigate", { url }); }
  async evaluate(expression) {
    const r = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`evaluate: ${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description || ""}`);
    return r.result.value;
  }
  async click(x, y) {
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
      await this.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });
  }
  async press(key) {
    const parts = key.split("+");
    const main = parts[parts.length - 1];
    const mods = parts.slice(0, -1).map((p) => p.toLowerCase());
    const modifiers = (mods.includes("alt") ? 1 : 0) | (mods.includes("control") || mods.includes("ctrl") ? 2 : 0) |
      (mods.includes("meta") ? 4 : 0) | (mods.includes("shift") ? 8 : 0);
    const KEYS = {
      Tab: { key: "Tab", code: "Tab", vk: 9 },
      Enter: { key: "Enter", code: "Enter", vk: 13, text: "\r" },
      Escape: { key: "Escape", code: "Escape", vk: 27 },
      Space: { key: " ", code: "Space", vk: 32, text: " " },
      ArrowDown: { key: "ArrowDown", code: "ArrowDown", vk: 40 },
      ArrowUp: { key: "ArrowUp", code: "ArrowUp", vk: 38 },
      ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", vk: 37 },
      ArrowRight: { key: "ArrowRight", code: "ArrowRight", vk: 39 },
      Home: { key: "Home", code: "Home", vk: 36 },
      End: { key: "End", code: "End", vk: 35 },
      Backspace: { key: "Backspace", code: "Backspace", vk: 8 },
    };
    const spec = KEYS[main] || (main.length === 1
      ? { key: modifiers & 8 ? main.toUpperCase() : main.toLowerCase(),
          code: /[a-z]/i.test(main) ? `Key${main.toUpperCase()}` : `Digit${main}`,
          vk: main.toUpperCase().charCodeAt(0), text: modifiers & 8 ? main.toUpperCase() : main.toLowerCase() }
      : { key: main, code: main, vk: 0 });
    const base = { key: spec.key, code: spec.code, windowsVirtualKeyCode: spec.vk,
      nativeVirtualKeyCode: spec.vk, modifiers };
    await this.send("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(spec.text ? { text: spec.text } : {}) });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  }
  async screenshot(path) {
    const { data } = await this.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    writeFileSync(path, Buffer.from(data, "base64"));
  }
  errors() {
    const pageErrors = [], consoleErrors = [];
    for (const e of this.events) {
      if (e.method === "Runtime.exceptionThrown")
        pageErrors.push(e.params.exceptionDetails?.exception?.description || e.params.exceptionDetails?.text || "exception");
      if (e.method === "Runtime.consoleAPICalled" && e.params.type === "error")
        consoleErrors.push(e.params.args?.map((a) => a.value ?? a.description ?? "").join(" "));
      if (e.method === "Log.entryAdded" && e.params.entry.level === "error")
        consoleErrors.push(e.params.entry.text);
    }
    return { pageErrors, consoleErrors };
  }
  async close() {
    try { this.ws?.close(); } catch {}
    try { this.proc?.kill("SIGKILL"); } catch {}
    await sleep(200);
    try { rmSync(this.profile, { recursive: true, force: true }); } catch {}
  }
}

class PlaywrightDriver {
  constructor(vp, pw) { this.vp = vp; this.pw = pw; this.pageErrors = []; this.consoleErrors = []; }
  async open() {
    this.browser = await this.pw.mod.chromium.launch({
      executablePath: CHROME || undefined, args: ["--no-sandbox", "--disable-dev-shm-usage", "--mute-audio"],
    });
    this.context = await this.browser.newContext({
      viewport: { width: this.vp.width, height: this.vp.height },
      isMobile: this.vp.mobile, hasTouch: this.vp.mobile, deviceScaleFactor: 1,
      reducedMotion: this.vp.reducedMotion ? "reduce" : "no-preference",
    });
    await this.context.addInitScript(SEED);
    this.page = await this.context.newPage();
    this.page.on("pageerror", (e) => this.pageErrors.push(String(e)));
    this.page.on("console", (m) => { if (m.type() === "error") this.consoleErrors.push(m.text()); });
  }
  async goto(url) { await this.page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 }); }
  async evaluate(expression) { return this.page.evaluate(expression); }
  async click(x, y) { await this.page.mouse.click(x, y); }
  async press(key) { await this.page.keyboard.press(key); }
  async screenshot(path) { await this.page.screenshot({ path }); }
  errors() { return { pageErrors: this.pageErrors, consoleErrors: this.consoleErrors }; }
  async close() { try { await this.browser?.close(); } catch {} }
}

// ------------------------------------------------------------------- server
async function waitHttp(url, timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await fetch(url); if (r.status < 500) return r.status; } catch {}
    await sleep(500);
  }
  throw new Error(`servidor não respondeu em ${url} (${timeoutMs}ms)`);
}
async function startServer() {
  if (process.env.E2E_BASE_URL) return { base: process.env.E2E_BASE_URL.replace(/\/$/, ""), proc: null, how: "E2E_BASE_URL" };
  const base = `http://127.0.0.1:${PORT}`;
  try { await fetch(base, { signal: AbortSignal.timeout(800) }); throw new Error(`porta ${PORT} já em uso — defina E2E_PORT ou E2E_BASE_URL`); }
  catch (e) { if (!/fetch failed|abort|ECONNREFUSED/i.test(String(e.cause || e))) throw e; }
  const nextBin = join(ROOT, "node_modules/.bin/next");
  if (!existsSync(nextBin)) throw new Error("node_modules/.bin/next não existe — rode npm install antes (este script não instala)");
  const proc = spawn(nextBin, ["dev", "-p", String(PORT), "-H", "127.0.0.1"], {
    cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  });
  let log = "";
  proc.stdout.on("data", (d) => { log += d; }); proc.stderr.on("data", (d) => { log += d; });
  try { await waitHttp(base + "/", 120000); }
  catch (e) { proc.kill("SIGKILL"); throw new Error(`${e.message}\n--- next dev ---\n${log.slice(-2000)}`); }
  return { base, proc, how: `next dev -p ${PORT} (spawnado pelo harness)` };
}

// --------------------------------------------------------------------- run
async function waitFor(driver, expression, label, timeoutMs = 60000) {
  const t0 = Date.now(); let last;
  while (Date.now() - t0 < timeoutMs) {
    try { last = await driver.evaluate(expression); if (last) return last; } catch (e) { last = String(e); }
    await sleep(200);
  }
  throw new Error(`timeout (${timeoutMs}ms) esperando: ${label}; último=${JSON.stringify(last)?.slice(0, 300)}`);
}

async function runViewport(vp, base, pw, driverKind) {
  const checks = [];
  // gate=true reprova o passe; gate=false é baseline medido (reporta, não reprova)
  const check = (name, ok, detail = "", gate = true) => {
    checks.push({ name, ok: !!ok, detail, gate }); return !!ok;
  };
  const shots = [];
  const a11y = {}, keyboard = {}, motion = {};
  try { rmSync(join(OUT_DIR, `${vp.name}-99-failure.png`), { force: true }); } catch {}
  const shot = async (driver, step) => {
    const file = join(OUT_DIR, `${vp.name}-${step}.png`);
    await driver.screenshot(file); shots.push(file); return file;
  };
  const driver = driverKind === "playwright" ? new PlaywrightDriver(vp, pw) : new CdpDriver(vp);
  // clique como pessoa: se o alvo nasceu fora da tela (ex.: rodapé do diálogo
  // em paisagem baixa), rola até ele antes de clicar — o check de "visível no
  // viewport" usa a posição INICIAL, então o problema continua registrado.
  const clickMeasured = async (measured, findExpr) => {
    if (!measured.inViewport) {
      await driver.evaluate(pageExpr((H, find) => {
        const el = find === "skip" ? document.querySelector("[data-skip]")
          : H.buttonsByText(find.split("|")).filter(H.vis)[0];
        if (el) el.scrollIntoView({ block: "center", inline: "center" });
        return !!el;
      }, findExpr));
      await sleep(350);
      const again = findExpr === "skip" ? await driver.evaluate(exprSkip)
        : await driver.evaluate(exprButton(findExpr.split("|")));
      if (again) measured = again;
    }
    await driver.click(measured.rect.cx, measured.rect.cy);
    return measured;
  };

  // Auditoria medida de uma tela -> checks gate/baseline + números guardados.
  const auditScreen = async (screen) => {
    const audit = await driver.evaluate(exprAudit(screen));
    a11y[screen] = audit;
    check(`${screen} a11y: lang pt/pt-BR`, /^pt(-BR)?$/i.test(audit.lang),
      `lang="${audit.lang}" dir="${audit.dir}" title="${audit.title}"`);
    check(`${screen} a11y: todo interativo tem nome (sem nome / só title = 0)`,
      audit.names.unnamed === 0 && audit.names.titleOnly === 0,
      `interativos=${audit.names.interactive} semNome=${audit.names.unnamed} sóTitle=${audit.names.titleOnly} ` +
      `sóPlaceholder=${audit.names.placeholderOnly} fontes=${JSON.stringify(audit.names.sources)}` +
      (audit.names.unnamedList.length ? ` semNomeLista=${JSON.stringify(audit.names.unnamedList.map((d) => `${d.tag}[${d.role || d.type}] "${d.text}" ${d.rect.width}x${d.rect.height}`))}` : "") +
      (audit.names.titleOnlyList.length ? ` sóTitleLista=${JSON.stringify(audit.names.titleOnlyList.map((d) => `${d.tag} "${d.name}"`))}` : ""));
    check(`${screen} a11y: sem overflow horizontal (ofensores = 0)`,
      !audit.overflow.horizontalOverflow && audit.overflow.offenders.length === 0,
      `scrollW=${audit.overflow.docScrollWidth} bodyScrollW=${audit.overflow.bodyScrollWidth} innerW=${audit.innerWidth} ` +
      `ofensores=${JSON.stringify(audit.overflow.offenders)} totalmenteFora=${audit.overflow.fullyOffscreen}`);
    const targetsClean = audit.targets.under24 === 0;
    check(`${screen} a11y: alvos <24px = 0 (<44px só reportado)${targetsClean ? "" : " (baseline, não reprova)"}`, targetsClean,
      `medidos=${audit.targets.measured} <24=${audit.targets.under24} <44=${audit.targets.under44} ` +
      `isentosInline=${audit.targets.exemptInline} desativados=${audit.targets.disabled} ` +
      `piores=${JSON.stringify(audit.targets.worst)}`, targetsClean);
    const contrastClean = audit.contrast.fail === 0 && audit.contrast.sampled > 0;
    check(`${screen} a11y: contraste amostrado sem falha${contrastClean ? "" : " (baseline, não reprova)"}`, contrastClean,
      `candidatos=${audit.contrast.candidates} amostrados=${audit.contrast.sampled} passa=${audit.contrast.pass} ` +
      `falha=${audit.contrast.fail} indeterminado=${audit.contrast.indeterminate} ` +
      `motivos=${JSON.stringify(audit.contrast.indeterminateReasons)} minRatio=${audit.contrast.minRatio} ` +
      `piores=${JSON.stringify(audit.contrast.failList.slice(0, 8))}`, contrastClean);
    return audit;
  };

  const motionScreen = async (screen, gateReduced) => {
    const m = await driver.evaluate(exprMotion);
    motion[screen] = m;
    const detail = `matchReduce=${m.matchReduce} animações=${m.animationsTotal} rodando=${m.running} ` +
      `infinitas=${m.runningInfinite} infinitasNãoIsentas=${m.runningInfiniteNonExempt} isentasSpinner=${m.exemptInfinite} ` +
      `lista=${JSON.stringify(m.infiniteList)} finitaMaisLongaMs=${m.longestFiniteMs} ` +
      `transiçõesAmostradas=${m.transitionSampled} >50ms=${m.transitionsOver50ms} maxTransiçãoMs=${m.maxTransitionMs}`;
    if (vp.reducedMotion && gateReduced) {
      check(`${screen} reduced-motion: reduce ativo, 0 animação infinita, 0 transição >50ms`,
        m.matchReduce && m.runningInfiniteNonExempt === 0 && m.transitionsOver50ms === 0, detail);
    } else {
      check(`${screen} motion (medido${vp.reducedMotion ? ", intro não reprova" : ""})`,
        m.matchReduce === !!vp.reducedMotion, detail, false);
    }
    return m;
  };

  // Tab até o alvo medindo a trilha inteira. Guardas de foco do Radix e
  // paradas no body são contados à parte, não poluem a trilha.
  const tabUntil = async (label, isTarget, maxTabs) => {
    const trail = [];
    let guardHits = 0, bodyHits = 0, devPortalHits = 0, target = null, tabs = 0;
    for (let i = 0; i < maxTabs; i++) {
      await driver.press("Tab");
      tabs++;
      await sleep(60);
      const f = await driver.evaluate(exprFocus);
      if (!f.focused) { bodyHits++; continue; }
      if (f.isFocusGuard) { guardHits++; continue; }
      if (f.isDevPortal) { devPortalHits++; continue; }
      trail.push(f);
      if (isTarget(f)) { target = f; break; }
    }
    const distinct = new Set(trail.map((f) => `${f.tag}|${f.role}|${f.name}|${Math.round(f.rect.left)},${Math.round(f.rect.top)}`));
    const stats = {
      label, found: !!target, tabs, maxTabs,
      trailLength: trail.length, distinct: distinct.size, guardHits, bodyHits, devPortalHits,
      unnamedInTrail: trail.filter((f) => !f.name).length,
      noIndicatorInTrail: trail.filter((f) => !f.indicator || !f.focusVisible).length,
      noIndicatorList: trail.filter((f) => !f.indicator || !f.focusVisible)
        .map((f) => `${f.tag} "${f.name}" fv=${f.focusVisible} ind=${f.indicatorKinds.join("+") || "nenhum"}`).slice(0, 10),
      notInViewportInTrail: trail.filter((f) => !f.inViewport).length,
      inDialogInTrail: trail.filter((f) => f.inDialog).length,
      target: target ? { tag: target.tag, name: target.name, nameSource: target.nameSource,
        focusVisible: target.focusVisible, indicator: target.indicator,
        indicatorKinds: target.indicatorKinds, inViewport: target.inViewport, rect: target.rect } : null,
      trailNames: trail.map((f) => f.name || `(${f.tag} sem nome)`),
    };
    keyboard[label] = stats;
    return stats;
  };
  const keyboardCheck = (label, stats, extraOk = true, extraDetail = "") => {
    check(`teclado ${label}: alvo alcançável por Tab com foco visível`,
      stats.found && stats.target.focusVisible && stats.target.indicator &&
        stats.target.inViewport && stats.unnamedInTrail === 0 && extraOk,
      `tabs=${stats.tabs}/${stats.maxTabs} trilha=${stats.trailLength} distintos=${stats.distinct} ` +
      `semNomeNaTrilha=${stats.unnamedInTrail} semIndicadorNaTrilha=${stats.noIndicatorInTrail} ` +
      `foraDoViewportNaTrilha=${stats.notInViewportInTrail} dentroDoDiálogo=${stats.inDialogInTrail} ` +
      `guardasRadix=${stats.guardHits} paradasBody=${stats.bodyHits} paradasPortalDev=${stats.devPortalHits} alvo=${JSON.stringify(stats.target)} ${extraDetail}`);
    const trailClean = stats.noIndicatorInTrail === 0;
    check(`teclado ${label}: trilha inteira com indicador de foco${trailClean ? "" : " (baseline, não reprova)"}`,
      trailClean, `semIndicador=${stats.noIndicatorInTrail}/${stats.trailLength} lista=${JSON.stringify(stats.noIndicatorList)}`,
      trailClean);
  };

  try {
    await driver.open();
    await driver.goto(base + "/");

    // 1) intro + skip visível dentro do viewport
    await waitFor(driver, exprSkip, "[data-skip] da intro visível", 90000);
    await sleep(600); // deixa a coreografia aparecer no screenshot
    const skip = await driver.evaluate(exprSkip);
    await shot(driver, "01-intro");
    check("intro: botão Skip visível", true, `"${skip.text}" rect=${JSON.stringify(skip.rect)}`);
    check("intro: Skip dentro do viewport", skip.inViewport);
    await auditScreen("intro");
    await motionScreen("intro", false);

    // 2) clique real no Skip -> intro some
    const t0 = Date.now();
    await clickMeasured(skip, "skip");
    await waitFor(driver, exprIntroGone, "intro sumir após Skip", 5000);
    check("intro: Skip fecha a intro", true, `${Date.now() - t0}ms até sumir`);

    // 3) home
    await waitFor(driver, exprButton(["Nova edição", "New edit", "Nueva edición"]), "botão Nova edição na home");
    await sleep(500);
    const newBtn = await driver.evaluate(exprButton(["Nova edição", "New edit", "Nueva edición"]));
    await shot(driver, "02-home");
    check("home: Nova edição visível no viewport", newBtn.inViewport, `"${newBtn.text}" rect=${JSON.stringify(newBtn.rect)}`);
    await auditScreen("home");
    await motionScreen("home", true);

    // 4) diálogo de nova edição
    await clickMeasured(newBtn, "Nova edição|New edit|Nueva edición");
    await waitFor(driver, exprButton(["Criar edição", "Create edit", "Crear edición"]), "botão Criar edição");
    await sleep(400);
    const createBtn = await driver.evaluate(exprButton(["Criar edição", "Create edit", "Crear edición"]));
    await shot(driver, "03-new-project");
    check("nova edição: Criar visível no viewport", createBtn.inViewport, `rect=${JSON.stringify(createBtn.rect)}`);
    await auditScreen("dialogo");

    // 5) editor: Export/Exportar visível, dentro do viewport e único
    await clickMeasured(createBtn, "Criar edição|Create edit|Crear edición");
    await waitFor(driver, exprButton(["Exportar", "Export"]), "botão Export/Exportar no editor", 90000);
    await sleep(1000); // animação de entrada da TopBar assenta
    const exp = await driver.evaluate(exprButton(["Exportar", "Export"]));
    await shot(driver, "04-editor");
    check("editor: Export visível", true, `"${exp.text}" count=${exp.count} rect=${JSON.stringify(exp.rect)}`);
    check("editor: Export dentro do viewport (não cortado)", exp.inViewport);
    check("editor: Export único (sem duplicado embaixo)", exp.count === 1, `count=${exp.count} all=${JSON.stringify(exp.all)}`);
    // Barras nunca cortam botão em silêncio (regressão tablet ~600px CSS):
    // topbar = todo botão visível inteiro no viewport; toolbar rolável =
    // se há conteúdo fora, a seta de rolagem tem que estar visível.
    const bars = await driver.evaluate(`(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden"; };
      const top = document.querySelector(".gc-topbar");
      const cutTop = top ? [...top.querySelectorAll("button, input, label")].filter(vis)
        .map((el) => ({ name: el.getAttribute("aria-label") || el.textContent.trim().slice(0, 24),
          left: Math.round(el.getBoundingClientRect().left), right: Math.round(el.getBoundingClientRect().right) }))
        .filter((b) => b.left < -1 || b.right > innerWidth + 1) : [{ name: "sem topbar" }];
      const scrollers = [...document.querySelectorAll(".gc-toolbar-scroll")].map((el) => {
        const wrap = el.parentElement;
        const arrows = wrap ? [...wrap.querySelectorAll("button")].filter((b) =>
          /ver mais|ver itens|see more|see previous|ver elementos/i.test(b.getAttribute("aria-label") || "") && vis(b)).length : 0;
        return { scrollW: el.scrollWidth, clientW: el.clientWidth, arrows,
          scrollable: el.scrollWidth > el.clientWidth + 4 };
      });
      return { innerW: innerWidth, cutTop, scrollers };
    })()`);
    check("editor: topbar sem botão cortado", bars.cutTop.length === 0, JSON.stringify(bars));
    check("editor: toolbar rolável sempre com seta visível",
      bars.scrollers.every((s) => !s.scrollable || s.arrows > 0), JSON.stringify(bars.scrollers));
    await auditScreen("editor");
    await motionScreen("editor", true);

    // 6) caminho de teclado do zero: limpa storage (projeto criado acima não
    // vaza), reload, e navega só com Tab/Enter/Shift+Tab.
    await driver.evaluate(`(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} })(); ${SEED}`);
    await driver.goto(base + "/");
    await waitFor(driver, exprSkip, "[data-skip] da intro (teclado)", 90000);
    await sleep(400);
    const kbIntro = await tabUntil("intro", (f) => f.isSkip, 30);
    await shot(driver, "05-keyboard-intro");
    keyboardCheck("intro", kbIntro);
    await driver.press("Enter");
    await waitFor(driver, exprIntroGone, "intro sumir após Enter no Skip", 5000);
    check("teclado intro: Enter no Skip fecha a intro", true);

    await waitFor(driver, exprButton(["Nova edição", "New edit", "Nueva edición"]), "Nova edição (teclado)");
    await sleep(400);
    const kbHome = await tabUntil("home",
      (f) => ["Nova edição", "New edit", "Nueva edición"].includes(f.name), 60);
    keyboardCheck("home", kbHome);
    await driver.press("Enter");
    await waitFor(driver, exprButton(["Criar edição", "Create edit", "Crear edición"]), "Criar edição (teclado)");
    await sleep(400);
    check("teclado home: Enter em Nova edição abre o diálogo", true);

    const kbDialog = await tabUntil("dialogo",
      (f) => ["Criar edição", "Create edit", "Crear edición"].includes(f.name), 60);
    await shot(driver, "06-keyboard-dialog");
    keyboardCheck("dialogo", kbDialog,
      kbDialog.inDialogInTrail === kbDialog.trailLength,
      `focoPresoNoDiálogo=${kbDialog.inDialogInTrail}/${kbDialog.trailLength}`);
    await driver.press("Enter");
    await waitFor(driver, exprButton(["Exportar", "Export"]), "Exportar no editor (teclado)", 90000);
    await sleep(800);
    check("teclado dialogo: Enter em Criar edição abre o editor", true);

    const kbEditor = await tabUntil("editor",
      (f) => ["Exportar", "Export"].includes(f.name), 120);
    await shot(driver, "07-keyboard-editor");
    keyboardCheck("editor", kbEditor);
    if (kbEditor.found) {
      // registra a 1ª tentativa como veio; se o foco caiu no body (re-render
      // tirou o nó focado), tenta mais uma vez e o detalhe mostra as duas
      const attempts = [];
      let back = null;
      for (let i = 0; i < 2; i++) {
        await driver.press("Shift+Tab");
        await sleep(200);
        back = await driver.evaluate(exprFocus);
        attempts.push(back.focused ? `${back.tag} "${back.name}"` : `${back.tag} (sem foco)`);
        if (back.focused && !back.isDevPortal) break;
      }
      check("teclado editor: Shift+Tab volta o foco",
        back.focused && !["Exportar", "Export"].includes(back.name),
        `tentativas=${JSON.stringify(attempts)} fv=${back.focusVisible} indicador=${back.indicator}`);
    }
  } catch (e) {
    check("fluxo completo sem exceção do harness", false, String(e.message || e));
    try { await shot(driver, "99-failure"); } catch {}
  }
  try {
    const { pageErrors, consoleErrors } = driver.errors();
    check("sem pageerror (exceção JS)", pageErrors.length === 0, pageErrors.join(" | ").slice(0, 500));
    if (consoleErrors.length)
      checks.push({ name: "console.error (aviso, não reprova)", ok: true, gate: false,
        detail: [...new Set(consoleErrors)].join(" | ").slice(0, 500) });
  } catch {}
  await driver.close();
  const gateChecks = checks.filter((c) => c.gate);
  return { viewport: vp.name, width: vp.width, height: vp.height, mobile: vp.mobile,
    reducedMotion: !!vp.reducedMotion,
    ok: gateChecks.every((c) => c.ok),
    gateTotal: gateChecks.length, gatePassed: gateChecks.filter((c) => c.ok).length,
    baselineTotal: checks.length - gateChecks.length,
    baselineFailed: checks.filter((c) => !c.gate && !c.ok).length,
    checks, a11y, keyboard, motion, screenshots: shots };
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const pw = await loadPlaywright();
  const forced = (process.env.E2E_DRIVER || "").toLowerCase();
  const driverKind = forced === "playwright" || forced === "cdp" ? forced : pw ? "playwright" : "cdp";
  if (driverKind === "playwright" && !pw)
    throw new Error("E2E_DRIVER=playwright mas playwright/playwright-core não resolve neste repo (não vou instalar)");
  console.log(`[e2e] driver=${driverKind}${pw ? ` (playwright de: ${pw.from})` : " (playwright não resolvível no repo)"}`);
  console.log(`[e2e] chromium=${CHROME || "NÃO ENCONTRADO"} ${CHROME_VERSION}`);
  console.log(`[e2e] out=${OUT_DIR} viewports=${VIEWPORTS.map((v) => v.name).join(",")}`);

  const server = await startServer();
  console.log(`[e2e] servidor=${server.base} (${server.how})`);
  const results = [];
  try {
    for (const vp of VIEWPORTS) {
      const r = await runViewport(vp, server.base, pw, driverKind);
      results.push(r);
      console.log(`[e2e] ${vp.name}: ${r.ok ? "PASS" : "FAIL"} (gate ${r.gatePassed}/${r.gateTotal}, baseline fora do ideal ${r.baselineFailed}/${r.baselineTotal})`);
      for (const c of r.checks)
        console.log(`  ${c.ok ? "✓" : c.gate ? "✗" : "⚠"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
    }
  } finally {
    if (server.proc) { server.proc.kill("SIGTERM"); await sleep(500); try { server.proc.kill("SIGKILL"); } catch {} }
  }

  const report = {
    when: new Date().toISOString(), driver: driverKind,
    playwrightResolvable: pw ? pw.from : null, chromium: CHROME, chromiumVersion: CHROME_VERSION,
    baseUrl: server.base, serverHow: server.how, outDir: OUT_DIR,
    ok: results.every((r) => r.ok), results,
  };
  writeFileSync(join(OUT_DIR, "report.json"), JSON.stringify(report, null, 2));
  const a11yLines = (r) => Object.values(r.a11y).map((a) =>
    `- a11y ${a.screen}: lang="${a.lang}" interativos=${a.names.interactive} semNome=${a.names.unnamed} ` +
    `sóTitle=${a.names.titleOnly} alvosMedidos=${a.targets.measured} <24=${a.targets.under24} <44=${a.targets.under44} ` +
    `contraste amostrados=${a.contrast.sampled} passa=${a.contrast.pass} falha=${a.contrast.fail} ` +
    `indeterminado=${a.contrast.indeterminate} ${JSON.stringify(a.contrast.indeterminateReasons)} minRatio=${a.contrast.minRatio} ` +
    `overflow scrollW=${a.overflow.docScrollWidth}/${a.innerWidth} ofensores=${a.overflow.offenders.length} totalmenteFora=${a.overflow.fullyOffscreen}`);
  const keyboardLines = (r) => Object.values(r.keyboard).map((k) =>
    `- teclado ${k.label}: achou=${k.found} tabs=${k.tabs}/${k.maxTabs} distintos=${k.distinct} ` +
    `semNomeNaTrilha=${k.unnamedInTrail} semIndicadorNaTrilha=${k.noIndicatorInTrail} ` +
    `foraDoViewport=${k.notInViewportInTrail} dentroDoDiálogo=${k.inDialogInTrail}/${k.trailLength} ` +
    `alvo=${k.target ? `"${k.target.name}" fv=${k.target.focusVisible} indicador=${k.target.indicatorKinds.join("+")}` : "não alcançado"}`);
  const motionLines = (r) => Object.entries(r.motion).map(([screen, m]) =>
    `- motion ${screen}: matchReduce=${m.matchReduce} rodando=${m.running} infinitas=${m.runningInfinite} ` +
    `infinitasNãoIsentas=${m.runningInfiniteNonExempt} isentasSpinner=${m.exemptInfinite} ` +
    `transições>50ms=${m.transitionsOver50ms}/${m.transitionSampled} maxTransiçãoMs=${m.maxTransitionMs}`);
  const md = [
    `# GalaxyCut — smoke e2e UI + acessibilidade medida`, ``,
    `- Quando: ${report.when}`, `- Driver: ${driverKind}${pw ? ` (playwright: ${pw.from})` : " (CDP puro; playwright não resolvível no repo)"}`,
    `- Chromium: ${CHROME || "não encontrado"} ${CHROME_VERSION}`,
    `- Servidor: ${server.base} (${server.how})`, `- Resultado (só gates): **${report.ok ? "PASS" : "FAIL"}**`,
    `- Gates: lang, nomes (sem nome/só title), overflow com ofensores, caminho de teclado, reduced-motion.`,
    `- Baseline (⚠ reporta, não reprova; vira gate quando passa limpo): alvos <24/<44, contraste amostrado, indicador na trilha inteira.`, ``,
    ...results.flatMap((r) => [
      `## ${r.viewport}${r.reducedMotion ? " (prefers-reduced-motion: reduce)" : ""} — ${r.ok ? "PASS" : "FAIL"} ` +
        `(gate ${r.gatePassed}/${r.gateTotal}, baseline fora do ideal ${r.baselineFailed}/${r.baselineTotal})`, ``,
      ...a11yLines(r), ...keyboardLines(r), ...motionLines(r), ``,
      ...r.checks.map((c) => `- ${c.ok ? "✓" : c.gate ? "✗" : "⚠"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`),
      ``, ...r.screenshots.map((s) => `- screenshot: ${s}`), ``,
    ]),
  ].join("\n");
  writeFileSync(join(OUT_DIR, "report.md"), md);
  console.log(`[e2e] relatório: ${join(OUT_DIR, "report.md")}`);
  process.exit(report.ok ? 0 : 1);
}

main().catch((e) => { console.error(`[e2e] ERRO: ${e.stack || e}`); process.exit(2); });
