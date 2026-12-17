#!/usr/bin/env node
/**
 * GalaxyCut — smoke e2e de UI (fase 1), sem dependência nova.
 *
 * Driver preferido: Playwright, SE `playwright`/`playwright-core` já estiver
 * resolvível no repo (ou apontado por E2E_PLAYWRIGHT_PATH). Caso contrário
 * usa o Chromium já instalado na máquina via CDP puro (WebSocket/fetch do
 * Node >= 22) — nenhum pacote é instalado por este script.
 *
 * Uso:
 *   node tests/e2e/smoke.mjs
 *   E2E_OUT_DIR=/caminho/screenshots node tests/e2e/smoke.mjs
 *   E2E_BASE_URL=http://127.0.0.1:3000 node tests/e2e/smoke.mjs  # servidor já no ar
 *   E2E_VIEWPORTS=390x844,1366x768 node tests/e2e/smoke.mjs
 *   E2E_DRIVER=cdp|playwright node tests/e2e/smoke.mjs
 *   CHROME_PATH=/caminho/chrome node tests/e2e/smoke.mjs
 *
 * Sem E2E_BASE_URL, sobe `next dev` local (node_modules/.bin/next) numa porta
 * livre de teste e derruba no fim. Não edita src/ nem package.json.
 *
 * Por viewport: intro presente -> screenshot -> clique REAL no [data-skip]
 * -> intro some -> home -> Nova edição -> Criar edição -> Export/Exportar
 * visível dentro do viewport (e único) + sem overflow horizontal em cada tela.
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
  { name: "1366x768", width: 1366, height: 768, mobile: false },
];
const wanted = (process.env.E2E_VIEWPORTS || "").split(",").map((s) => s.trim()).filter(Boolean);
const VIEWPORTS = wanted.length ? ALL_VIEWPORTS.filter((v) => wanted.includes(v.name)) : ALL_VIEWPORTS;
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
// sem checagem de atualização (rede) e sem tour guiado sobre o editor.
const SEED = `(() => { try {
  localStorage.setItem("galaxycut_lang_v1", "pt");
  localStorage.setItem("galaxycut_settings_v1", JSON.stringify({
    onboarded: true, introSound: false, autoUpdateCheck: false, guidedShortDone: true,
  }));
} catch (e) {} })();`;

// ------------------------------------------------------- helpers na página
const PAGE_HELPERS = `
  const __vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0; };
  const __rect = (el) => { const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height, left: r.left, top: r.top, right: r.right, bottom: r.bottom,
             cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; };
  const __inViewport = (r) => r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  const __buttonsByText = (texts) => [...document.querySelectorAll("button, [role=button], a")]
    .filter((el) => texts.includes((el.textContent || "").trim().replace(/\\s+/g, " ")));
`;
const exprSkip = `(() => { ${PAGE_HELPERS}
  const el = document.querySelector("[data-skip]");
  return el && __vis(el) ? { text: el.textContent.trim(), rect: __rect(el), inViewport: __inViewport(__rect(el)) } : null; })()`;
const exprIntroGone = `(() => !document.querySelector("[data-skip]"))()`;
const exprButton = (texts) => `(() => { ${PAGE_HELPERS}
  const els = __buttonsByText(${JSON.stringify(texts)}).filter(__vis);
  return els.length ? { count: els.length, text: els[0].textContent.trim(), rect: __rect(els[0]),
    inViewport: __inViewport(__rect(els[0])),
    all: els.map((e) => ({ text: e.textContent.trim(), rect: __rect(e), inViewport: __inViewport(__rect(e)) })) } : null; })()`;
const exprOverflow = `(() => { ${PAGE_HELPERS}
  const de = document.documentElement;
  const offenders = [];
  for (const el of document.querySelectorAll("body *")) {
    if (!__vis(el)) continue;
    if (getComputedStyle(el).pointerEvents === "none" || el.closest("[aria-hidden='true']")) continue;
    const r = el.getBoundingClientRect();
    if (r.right > innerWidth + 1 || r.left < -1) {
      // ignora o que está cortado por um ancestral com overflow hidden/clip
      let clipped = false, p = el.parentElement;
      while (p && p !== document.body) { const o = getComputedStyle(p).overflowX;
        if (o === "hidden" || o === "clip") { clipped = true; break; } p = p.parentElement; }
      if (!clipped) offenders.push({ tag: el.tagName.toLowerCase(),
        cls: String(el.className || "").slice(0, 80), text: (el.textContent || "").trim().slice(0, 40),
        left: Math.round(r.left), right: Math.round(r.right) });
      if (offenders.length >= 8) break;
    }
  }
  return { innerWidth, innerHeight, docScrollWidth: de.scrollWidth, bodyScrollWidth: document.body?.scrollWidth ?? 0,
    docClientWidth: de.clientWidth,
    horizontalOverflow: Math.max(de.scrollWidth, document.body?.scrollWidth ?? 0) > innerWidth + 1,
    offenders };
})()`;

// ------------------------------------------------------------------ drivers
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
    });
    await this.context.addInitScript(SEED);
    this.page = await this.context.newPage();
    this.page.on("pageerror", (e) => this.pageErrors.push(String(e)));
    this.page.on("console", (m) => { if (m.type() === "error") this.consoleErrors.push(m.text()); });
  }
  async goto(url) { await this.page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 }); }
  async evaluate(expression) { return this.page.evaluate(expression); }
  async click(x, y) { await this.page.mouse.click(x, y); }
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
  const check = (name, ok, detail = "") => { checks.push({ name, ok: !!ok, detail }); return !!ok; };
  const shots = [];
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
      await driver.evaluate(`(() => { ${PAGE_HELPERS}
        const el = document.querySelector("[data-skip]") && ${JSON.stringify(findExpr)}.startsWith("skip")
          ? document.querySelector("[data-skip]")
          : __buttonsByText(${JSON.stringify(findExpr.split("|"))}).filter(__vis)[0];
        el?.scrollIntoView({ block: "center", inline: "center" }); return !!el; })()`);
      await sleep(350);
      const again = findExpr.startsWith("skip") ? await driver.evaluate(exprSkip)
        : await driver.evaluate(exprButton(findExpr.split("|")));
      if (again) measured = again;
    }
    await driver.click(measured.rect.cx, measured.rect.cy);
    return measured;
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
    let ov = await driver.evaluate(exprOverflow);
    check("intro: sem overflow horizontal", !ov.horizontalOverflow,
      `scrollW=${ov.docScrollWidth} innerW=${ov.innerWidth} offenders=${JSON.stringify(ov.offenders)}`);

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
    ov = await driver.evaluate(exprOverflow);
    check("home: sem overflow horizontal", !ov.horizontalOverflow,
      `scrollW=${ov.docScrollWidth} innerW=${ov.innerWidth} offenders=${JSON.stringify(ov.offenders)}`);

    // 4) diálogo de nova edição
    await clickMeasured(newBtn, "Nova edição|New edit|Nueva edición");
    await waitFor(driver, exprButton(["Criar edição", "Create edit", "Crear edición"]), "botão Criar edição");
    await sleep(400);
    const createBtn = await driver.evaluate(exprButton(["Criar edição", "Create edit", "Crear edición"]));
    await shot(driver, "03-new-project");
    check("nova edição: Criar visível no viewport", createBtn.inViewport, `rect=${JSON.stringify(createBtn.rect)}`);
    ov = await driver.evaluate(exprOverflow);
    check("nova edição: sem overflow horizontal", !ov.horizontalOverflow,
      `scrollW=${ov.docScrollWidth} innerW=${ov.innerWidth} offenders=${JSON.stringify(ov.offenders)}`);

    // 5) editor: Export/Exportar visível, dentro do viewport e único
    await clickMeasured(createBtn, "Criar edição|Create edit|Crear edición");
    await waitFor(driver, exprButton(["Exportar", "Export"]), "botão Export/Exportar no editor", 90000);
    await sleep(1000); // animação de entrada da TopBar assenta
    const exp = await driver.evaluate(exprButton(["Exportar", "Export"]));
    await shot(driver, "04-editor");
    check("editor: Export visível", true, `"${exp.text}" count=${exp.count} rect=${JSON.stringify(exp.rect)}`);
    check("editor: Export dentro do viewport (não cortado)", exp.inViewport);
    check("editor: Export único (sem duplicado embaixo)", exp.count === 1, `count=${exp.count} all=${JSON.stringify(exp.all)}`);
    ov = await driver.evaluate(exprOverflow);
    check("editor: sem overflow horizontal", !ov.horizontalOverflow,
      `scrollW=${ov.docScrollWidth} innerW=${ov.innerWidth} offenders=${JSON.stringify(ov.offenders)}`);

  } catch (e) {
    check("fluxo completo sem exceção do harness", false, String(e.message || e));
    try { await shot(driver, "99-failure"); } catch {}
  }
  try {
    const { pageErrors, consoleErrors } = driver.errors();
    check("sem pageerror (exceção JS)", pageErrors.length === 0, pageErrors.join(" | ").slice(0, 500));
    if (consoleErrors.length)
      checks.push({ name: "console.error (aviso, não reprova)", ok: true, detail: [...new Set(consoleErrors)].join(" | ").slice(0, 500) });
  } catch {}
  await driver.close();
  return { viewport: vp.name, width: vp.width, height: vp.height, mobile: vp.mobile,
    ok: checks.every((c) => c.ok), checks, screenshots: shots };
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
      console.log(`[e2e] ${vp.name}: ${r.ok ? "PASS" : "FAIL"}`);
      for (const c of r.checks) console.log(`  ${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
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
  const md = [
    `# GalaxyCut — smoke e2e UI (fase 1)`, ``,
    `- Quando: ${report.when}`, `- Driver: ${driverKind}${pw ? ` (playwright: ${pw.from})` : " (CDP puro; playwright não resolvível no repo)"}`,
    `- Chromium: ${CHROME || "não encontrado"} ${CHROME_VERSION}`,
    `- Servidor: ${server.base} (${server.how})`, `- Resultado: **${report.ok ? "PASS" : "FAIL"}**`, ``,
    ...results.flatMap((r) => [
      `## ${r.viewport} — ${r.ok ? "PASS" : "FAIL"}`, ``,
      ...r.checks.map((c) => `- ${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`),
      ``, ...r.screenshots.map((s) => `- screenshot: ${s}`), ``,
    ]),
  ].join("\n");
  writeFileSync(join(OUT_DIR, "report.md"), md);
  console.log(`[e2e] relatório: ${join(OUT_DIR, "report.md")}`);
  process.exit(report.ok ? 0 : 1);
}

main().catch((e) => { console.error(`[e2e] ERRO: ${e.stack || e}`); process.exit(2); });
