// Regressão de segurança do IPC desktop (Fase 1 — A-09 / P1 arquitetura).
// Roda com o test runner nativo: `node --test test/` (sem dependências novas).
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const sec = require("../security.js");

test("export:saveat só grava em caminho aprovado pelo diálogo nativo", () => {
  const approved = new sec.ApprovedPaths();
  const chosen = path.join(path.sep, "home", "user", "Videos", "meu.mp4");
  // sem aprovação prévia (renderer/XSS inventando caminho): recusado
  assert.equal(approved.consume(chosen), false);
  assert.equal(approved.consume("/etc/cron.d/evil"), false);
  assert.equal(approved.consume("C:\\Windows\\System32\\evil.mp4"), false);
  // aprovado pelo main (diálogo): aceito uma única vez
  approved.approve(chosen);
  assert.equal(approved.consume(chosen), true);
  assert.equal(approved.consume(chosen), false, "aprovação é de uso único");
});

test("aprovação expira e não aceita caminho relativo nem vazio", () => {
  let now = 1_000_000;
  const approved = new sec.ApprovedPaths({ ttlMs: 1000, now: () => now });
  const chosen = path.resolve("video.mp4");
  approved.approve(chosen);
  now += 1001;
  assert.equal(approved.consume(chosen), false, "expirada");
  assert.throws(() => approved.approve("relativo/video.mp4"));
  assert.throws(() => approved.approve(""));
  assert.throws(() => approved.approve(null));
});

test("extensão de exportação é allowlist de mídia (nunca executável/script)", () => {
  for (const ok of ["a.mp4", "a.webm", "a.mov", "a.mkv", "a.gif", "a.mp3", "a.wav", "a.srt", "A.MP4"]) {
    assert.equal(sec.isAllowedExportPath("/tmp/" + ok), true, ok);
  }
  for (const bad of ["a.exe", "a.bat", "a.cmd", "a.sh", "a.js", "a.html", "a.msi", "a.dll", "sem-extensao", "a.mp4.exe"]) {
    assert.equal(sec.isAllowedExportPath("/tmp/" + bad), false, bad);
  }
  assert.equal(sec.allowedExportExt("exe"), null);
  assert.equal(sec.allowedExportExt(".MP4"), "mp4");
});

test("conteúdo do IPC precisa ser buffer de verdade, não vazio, com teto", () => {
  assert.equal(sec.bufferByteLength(new ArrayBuffer(10)), 10);
  assert.equal(sec.bufferByteLength(new Uint8Array(3)), 3);
  assert.throws(() => sec.assertExportBuffer("texto qualquer"));
  assert.throws(() => sec.assertExportBuffer(null));
  assert.throws(() => sec.assertExportBuffer(new ArrayBuffer(0)));
  assert.throws(() => sec.assertExportBuffer({ byteLength: 999 }));
});

test("open-external: hostname exato da allowlist, sem prefixo furável", () => {
  assert.equal(sec.isAllowedExternalUrl("https://github.com/lucasgabrieldevgg/galaxycut"), true);
  assert.equal(sec.isAllowedExternalUrl("https://galaxycut.vercel.app/"), true);
  assert.equal(sec.isAllowedExternalUrl("https://lucasgabrieldevgg.github.io/x"), true);
  // o furo antigo: regex de prefixo aceitava domínio disfarçado
  assert.equal(sec.isAllowedExternalUrl("https://github.com.evil.com/phish"), false);
  assert.equal(sec.isAllowedExternalUrl("https://github.com@evil.com/"), false);
  assert.equal(sec.isAllowedExternalUrl("http://github.com/x"), false, "só https");
  assert.equal(sec.isAllowedExternalUrl("file:///etc/passwd"), false);
  assert.equal(sec.isAllowedExternalUrl("javascript:alert(1)"), false);
  assert.equal(sec.isAllowedExternalUrl("não é url"), false);
});

test("caminho dentro da pasta exige fronteira de separador (pasta irmã não escapa)", () => {
  const root = path.join(path.sep, "home", "user", "Videos", "GalaxyCut");
  assert.equal(sec.isPathInside(root, path.join(root, "video.mp4")), true);
  assert.equal(sec.isPathInside(root, root), true);
  // o furo antigo: startsWith sem separador aceitava a pasta irmã de mesmo prefixo
  assert.equal(sec.isPathInside(root, root + "-evil" + path.sep + "video.mp4"), false);
  assert.equal(sec.isPathInside(root, path.join(root, "..", "fora.mp4")), false);
});

test("servidor local: resolve dentro de www/ e recusa traversal", () => {
  const root = path.join(path.sep, "app", "www");
  assert.equal(sec.resolveInside(root, "/index.html"), path.join(root, "index.html"));
  assert.equal(sec.resolveInside(root, "/_next/static/chunk.js"), path.join(root, "_next", "static", "chunk.js"));
  assert.equal(sec.resolveInside(root, "/../main.js"), null);
  assert.equal(sec.resolveInside(root, "/../../etc/passwd"), null);
  assert.equal(sec.resolveInside(root, "/%2e%2e/main.js"), null);
});

test("navegação do renderer fica presa na origem local do editor", () => {
  assert.equal(sec.isAllowedNavigation("http://127.0.0.1:39871/", "http://127.0.0.1:39871/"), true);
  assert.equal(sec.isAllowedNavigation("http://127.0.0.1:39871/editor", "http://127.0.0.1:39871/"), true);
  assert.equal(sec.isAllowedNavigation("https://evil.com/", "http://127.0.0.1:39871/"), false);
  assert.equal(sec.isAllowedNavigation("http://127.0.0.1:9999/", "http://127.0.0.1:39871/"), false, "outra porta local não é o editor");
  assert.equal(sec.isAllowedNavigation("file:///etc/passwd", "http://127.0.0.1:39871/"), false);
});

test("id de projeto/mídia é estrito (sem traversal disfarçado de id)", () => {
  assert.equal(sec.isSafeId("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(sec.isSafeId("../../etc"), false);
  assert.equal(sec.isSafeId(""), false);
  assert.equal(sec.isSafeId("a".repeat(41)), false);
  assert.equal(sec.isSafeId("id com espaço"), false);
  assert.equal(sec.isSafeId(123), false);
});

test("extensão de mídia do projeto nunca vira executável/script em disco", () => {
  assert.equal(sec.safeMediaExt("mp4"), "mp4");
  assert.equal(sec.safeMediaExt("JPEG"), "jpeg");
  assert.equal(sec.safeMediaExt("exe"), "bin");
  assert.equal(sec.safeMediaExt("../../sh"), "bin");
  assert.equal(sec.safeMediaExt(""), "bin");
});

test("payload JSON do IPC: objeto simples com teto de tamanho", () => {
  assert.equal(sec.assertJsonPayload({ a: 1 }, 1024), '{"a":1}');
  assert.throws(() => sec.assertJsonPayload([1, 2], 1024));
  assert.throws(() => sec.assertJsonPayload("texto", 1024));
  assert.throws(() => sec.assertJsonPayload(null, 1024));
  assert.throws(() => sec.assertJsonPayload({ grande: "x".repeat(2000) }, 1024));
});

test("A-12: renomear projeto move a pasta em disco (sem órfã nem duplicado)", () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gc-proj-"));
  const id = "550e8400-e29b-41d4-a716-446655440000";
  const first = sec.resolveProjectDir(root, id, "Meu Short");
  fs.mkdirSync(path.join(first, "media"), { recursive: true });
  fs.writeFileSync(path.join(first, "projeto.json"), "{}");
  const renamed = sec.resolveProjectDir(root, id, "Outro Nome");
  assert.equal(path.basename(renamed), `Outro-Nome__${id}`);
  assert.equal(fs.existsSync(path.join(renamed, "projeto.json")), true, "conteúdo acompanha o rename");
  assert.equal(fs.existsSync(first), false, "pasta antiga não fica órfã");
  const again = sec.resolveProjectDir(root, id, "Outro Nome");
  assert.equal(again, renamed);
  assert.equal(fs.readdirSync(root).length, 1, "um projeto, uma pasta");
  fs.rmSync(root, { recursive: true, force: true });
});
