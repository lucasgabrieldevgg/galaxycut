// Regressão do Crítico 0 (Fase 1): o pacote Electron saía SEM o editor
// (www/) e sem preload.js porque a lista `files` do electron-builder não
// incluía nenhum dos dois. Estes testes travam a configuração; o smoke
// test do artefato gerado fica em scripts/smoke-package.js (CI).
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const desktopDir = path.join(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(desktopDir, "package.json"), "utf8"));
const mainSrc = fs.readFileSync(path.join(desktopDir, "main.js"), "utf8");

test("electron-builder empacota editor (www/**), preload e main", () => {
  const files = pkg.build.files;
  assert.ok(Array.isArray(files), "build.files existe");
  for (const required of ["main.js", "preload.js", "security.js", "package.json", "www/**/*"]) {
    assert.ok(files.includes(required), `build.files precisa incluir ${required} (atual: ${files.join(", ")})`);
  }
});

test("tudo que o main.js carrega em runtime está na lista de arquivos", () => {
  // preload servido à janela e pasta www servida pelo servidor local
  assert.match(mainSrc, /preload\.js/);
  assert.match(mainSrc, /"www"/);
  // módulos locais require()d pelo main também precisam ir no pacote
  const localRequires = [...mainSrc.matchAll(/require\("\.\/([a-z0-9_-]+)\.js"\)/gi)].map((m) => `${m[1]}.js`);
  for (const mod of localRequires) {
    assert.ok(pkg.build.files.includes(mod), `main.js carrega ${mod} mas ele não está em build.files`);
    assert.ok(fs.existsSync(path.join(desktopDir, mod)), `${mod} existe em desktop/`);
  }
});

test("ícone da janela aponta para arquivo que existe", () => {
  const m = /icon:\s*path\.join\(__dirname,\s*"([^"]+)",\s*"([^"]+)"\)/.exec(mainSrc);
  assert.ok(m, "icon definido via path.join(__dirname, ...)");
  assert.ok(fs.existsSync(path.join(desktopDir, m[1], m[2])), `ícone ${m[1]}/${m[2]} existe`);
});

test("smoke test do artefato existe e é chamável pelo CI", () => {
  assert.ok(fs.existsSync(path.join(desktopDir, "scripts", "smoke-package.js")));
  assert.match(pkg.scripts["smoke:package"] ?? "", /smoke-package\.js/);
  assert.match(pkg.scripts.test ?? "", /node --test/);
});
