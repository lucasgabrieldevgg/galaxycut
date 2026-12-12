// Smoke test do pacote desktop (Crítico 0 da Fase 1).
// Abre o app.asar gerado pelo electron-builder e confirma que o editor
// (www/index.html) e a ponte (preload.js) estão DENTRO do artefato —
// sem isso o app instalado abre em 404, e foi assim por vários releases.
//
// Uso:
//   node scripts/smoke-package.js [caminho/do/app.asar]
// Sem argumento, procura o app.asar em desktop/release/** (linux-unpacked,
// win-unpacked, mac...). Sai com código 1 se algo obrigatório faltar —
// é esse exit code que faz o CI falhar se regredir.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const REQUIRED = ["/main.js", "/preload.js", "/security.js", "/package.json", "/www/index.html"];

/** lista os arquivos de um .asar (formato: header JSON com a árvore) */
function listAsar(asarPath) {
  // caminho normal: @electron/asar vem junto do electron-builder
  try {
    const asar = require("@electron/asar");
    return asar.listPackage(asarPath).map((p) => p.replace(/\\/g, "/"));
  } catch {
    /* cai pro parser manual abaixo */
  }
  // parser manual do header (pickle: [4][headerSize][...][json])
  const fd = fs.openSync(asarPath, "r");
  try {
    const prefix = Buffer.alloc(16);
    fs.readSync(fd, prefix, 0, 16, 0);
    const headerSize = prefix.readUInt32LE(4);
    const header = Buffer.alloc(headerSize);
    fs.readSync(fd, header, 0, headerSize, 8);
    const jsonLength = header.readUInt32LE(4);
    const tree = JSON.parse(header.toString("utf8", 8, 8 + jsonLength));
    const out = [];
    const walk = (node, base) => {
      for (const [name, child] of Object.entries(node.files || {})) {
        const full = `${base}/${name}`;
        out.push(full);
        if (child.files) walk(child, full);
      }
    };
    walk(tree, "");
    return out;
  } finally {
    fs.closeSync(fd);
  }
}

function findAsar(releaseDir) {
  const found = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name === "app.asar") found.push(full);
    }
  };
  walk(releaseDir);
  // o mais recente vence (release/ pode ter sobra de build anterior)
  found.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return found[0] || null;
}

function main() {
  const desktopDir = path.join(__dirname, "..");
  const asarPath = process.argv[2]
    ? path.resolve(process.argv[2])
    : findAsar(path.join(desktopDir, "release"));

  if (!asarPath || !fs.existsSync(asarPath)) {
    console.error("SMOKE FALHOU: app.asar não encontrado (rode o electron-builder antes).");
    process.exit(1);
  }

  const files = listAsar(asarPath);
  console.log(`app.asar: ${asarPath}`);
  console.log(`arquivos no pacote: ${files.length}`);
  for (const f of files.filter((f) => !f.startsWith("/node_modules"))) console.log(`  ${f}`);

  const missing = REQUIRED.filter((r) => !files.includes(r));
  const wwwCount = files.filter((f) => f.startsWith("/www/")).length;
  if (wwwCount < 2) missing.push("/www/** (editor com mais de um arquivo)");

  if (missing.length) {
    console.error(`SMOKE FALHOU: faltando no pacote: ${missing.join(", ")}`);
    console.error("O app instalado abriria sem o editor. Confira build.files no desktop/package.json.");
    process.exit(1);
  }
  console.log(`SMOKE OK: editor dentro do pacote (${wwwCount} arquivos em www/, preload.js presente).`);
}

if (require.main === module) main();

module.exports = { listAsar, findAsar, REQUIRED };
