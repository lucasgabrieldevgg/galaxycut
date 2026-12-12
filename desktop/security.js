// GalaxyCut desktop — validações de segurança do IPC (processo principal).
// Módulo puro (sem Electron) pra ser testável com `node --test`.
// Regra de ouro: o renderer NUNCA escolhe caminho de escrita sozinho —
// quem aprova destino é o main (diálogo nativo), e o conteúdo é conferido.
"use strict";

const path = require("node:path");
const fs = require("node:fs");

// Extensões que uma exportação do GalaxyCut pode gerar (vídeo/áudio/gif/
// legenda/imagem). Fora da lista — executável, script, html — não grava.
const EXPORT_EXTENSIONS = new Set([
  "mp4", "webm", "mov", "mkv", "avi", "gif",
  "mp3", "wav", "m4a", "aac", "ogg", "opus", "flac",
  "png", "jpg", "jpeg", "webp", "srt", "vtt",
]);

// Extensões que nunca podem nascer em disco a partir de mídia do projeto.
const DANGEROUS_EXTENSIONS = new Set([
  "exe", "dll", "bat", "cmd", "com", "msi", "ps1", "vbs", "js", "mjs", "cjs",
  "sh", "bash", "zsh", "html", "htm", "hta", "jar", "app", "dmg", "pkg",
  "deb", "rpm", "scr", "lnk", "reg", "wsf", "scf",
]);

const EXTERNAL_HOSTS = new Set([
  "github.com",
  "galaxycut.vercel.app",
  "lucasgabrieldevgg.github.io",
]);

const MAX_EXPORT_BYTES = 16 * 1024 * 1024 * 1024; // teto de sanidade (16 GiB)

/**
 * Caminhos de exportação aprovados pelo main (diálogo nativo de salvar).
 * Uso único + expiração: um XSS no renderer não consegue inventar destino,
 * e uma aprovação velha não vira passe permanente de escrita.
 */
class ApprovedPaths {
  constructor({ ttlMs = 24 * 3600 * 1000, max = 32, now = Date.now } = {}) {
    this.ttlMs = ttlMs;
    this.max = max;
    this.now = now;
    this.entries = new Map(); // caminho resolvido -> expira em (ms)
  }

  approve(filePath) {
    if (typeof filePath !== "string" || !filePath || !path.isAbsolute(filePath)) {
      throw new Error("caminho de exportação inválido");
    }
    this.prune();
    if (this.entries.size >= this.max) {
      // descarta a aprovação mais antiga em vez de crescer sem limite
      this.entries.delete(this.entries.keys().next().value);
    }
    this.entries.set(path.resolve(filePath), this.now() + this.ttlMs);
  }

  /** true (e consome) só se o caminho foi aprovado e ainda não expirou. */
  consume(filePath) {
    if (typeof filePath !== "string" || !filePath) return false;
    const key = path.resolve(filePath);
    const expires = this.entries.get(key);
    if (expires === undefined) return false;
    this.entries.delete(key);
    return expires >= this.now();
  }

  /** devolve a aprovação (ex.: escrita falhou e a pessoa vai tentar de novo) */
  restore(filePath) {
    try {
      this.approve(filePath);
    } catch {
      /* caminho inválido não volta pra lista */
    }
  }

  prune() {
    const t = this.now();
    for (const [key, expires] of this.entries) {
      if (expires < t) this.entries.delete(key);
    }
  }
}

function allowedExportExt(ext) {
  const clean = String(ext || "").toLowerCase().replace(/^\./, "");
  return EXPORT_EXTENSIONS.has(clean) ? clean : null;
}

function isAllowedExportPath(filePath) {
  if (typeof filePath !== "string" || !filePath) return false;
  return allowedExportExt(path.extname(filePath)) !== null;
}

/** tamanho em bytes se for buffer de verdade (ArrayBuffer/Uint8Array), senão -1 */
function bufferByteLength(data) {
  if (data instanceof ArrayBuffer) return data.byteLength;
  if (ArrayBuffer.isView(data)) return data.byteLength;
  return -1;
}

function assertExportBuffer(data) {
  const size = bufferByteLength(data);
  if (size < 0) throw new Error("conteúdo da exportação inválido");
  if (size === 0) throw new Error("exportação vazia");
  if (size > MAX_EXPORT_BYTES) throw new Error("exportação grande demais");
  return size;
}

/** open-external: https + hostname EXATO da allowlist (sem prefixo furável) */
function isAllowedExternalUrl(url) {
  if (typeof url !== "string") return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && EXTERNAL_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

/** true se `target` é `root` ou está dentro dele (fronteira de separador) */
function isPathInside(root, target) {
  if (typeof root !== "string" || typeof target !== "string") return false;
  const r = path.resolve(root);
  const t = path.resolve(target);
  return t === r || t.startsWith(r + path.sep);
}

/** resolve um caminho de URL dentro de `root`; null se tentar escapar */
function resolveInside(root, urlPath) {
  if (typeof urlPath !== "string") return null;
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const file = path.resolve(root, "." + decoded.replace(/\\/g, "/"));
  return isPathInside(root, file) ? file : null;
}

/** navegação do renderer presa na origem local do editor */
function isAllowedNavigation(url, appUrl) {
  try {
    return new URL(url).origin === new URL(appUrl).origin;
  } catch {
    return false;
  }
}

/** id de projeto/mídia: o formato que o app gera (uuid ou id-...), nada além */
function isSafeId(id) {
  return typeof id === "string" && /^[a-zA-Z0-9-]{1,40}$/.test(id);
}

/** extensão de mídia gravada em disco; perigosa/desconhecida vira .bin */
function safeMediaExt(ext) {
  const clean = String(ext || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
  if (!clean || DANGEROUS_EXTENSIONS.has(clean)) return "bin";
  return clean;
}

/** payload JSON do IPC: objeto simples, serializável, com teto de bytes */
function assertJsonPayload(data, maxBytes) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("payload inválido");
  }
  const json = JSON.stringify(data);
  if (json === undefined || Buffer.byteLength(json, "utf8") > maxBytes) {
    throw new Error("payload grande demais");
  }
  return json;
}

/**
 * A-12: pasta do projeto em disco é identificada pelo ID (sufixo __<id>),
 * não pelo nome. Renomear o projeto RENOMEIA a pasta existente — antes
 * criava pasta nova, a antiga ficava órfã, o projeto duplicava na lista
 * e as mídias eram reenviadas.
 */
function sanitizeDirName(name) {
  const clean = String(name || "edicao").replace(/[^\p{L}\p{N} _-]+/gu, "").replace(/\s+/g, "-").slice(0, 48);
  return clean || "edicao";
}

function resolveProjectDir(root, id, name) {
  if (!isSafeId(id)) throw new Error("id de projeto inválido");
  const wanted = path.join(root, `${sanitizeDirName(name)}__${id}`);
  let entries = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return wanted;
  }
  const existing = entries.find((e) => e.isDirectory() && e.name.endsWith(`__${id}`));
  if (!existing) return wanted;
  const current = path.join(root, existing.name);
  if (current === wanted) return wanted;
  try {
    fs.renameSync(current, wanted);
    return wanted;
  } catch {
    return current; // rename falhou (arquivo aberto?): segue na pasta que existe
  }
}

module.exports = {
  ApprovedPaths,
  EXPORT_EXTENSIONS,
  MAX_EXPORT_BYTES,
  allowedExportExt,
  isAllowedExportPath,
  bufferByteLength,
  assertExportBuffer,
  isAllowedExternalUrl,
  isPathInside,
  resolveInside,
  isAllowedNavigation,
  isSafeId,
  safeMediaExt,
  assertJsonPayload,
  sanitizeDirName,
  resolveProjectDir,
};
