// GalaxyCut — proxy de imagem (Vercel serverless): usado APENAS como fallback
// quando o navegador não consegue baixar uma imagem pública direto (CORS).
// Casos de uso: arrastar imagem de outra página (Google Imagens etc.) pra
// aba Mídia, e resultados de busca cujo host não manda cabeçalho CORS.
//
// Limites de segurança:
//  - só GET, só http/https, sem credenciais embutidas na URL;
//  - só content-type image/* (nada de proxy genérico);
//  - máximo 25 MB (teto aplicado DURANTE a leitura do corpo) e 10 segundos;
//  - redirect MANUAL (até 5 saltos) validando CADA salto;
//  - PROTEÇÃO SSRF com PINAGEM DE IP: o host é resolvido UMA vez, todos os
//    endereços são validados (loopback, rede privada, link-local incluindo
//    o metadata 169.254.169.254, IPv6 local/ULA e faixas de documentação são
//    recusados) e a conexão é feita DIRETO no IP validado — o hostname só
//    vai no Host e no SNI do TLS. Sem isso, validar e depois buscar pelo
//    nome (fetch) resolvia o DNS uma 2ª vez e um TTL 0 trocava o destino
//    pra rede interna entre a checagem e a conexão (DNS rebinding/TOCTOU).
//  - resposta com CSP sandbox + nosniff: SVG com <script> servido na origem
//    não executa ao abrir a URL direto (como <img>/blob continua normal).
// Não é raspagem: baixa a URL que o PRÓPRIO usuário arrastou/escolheu.

const dns = require("node:dns").promises;
const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const zlib = require("node:zlib");

const MAX_BYTES = 25 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 5;
const BROWSER_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36";
const REDIRECT_CODES = [301, 302, 303, 307, 308];
const BLOCKED_HOSTS = new Set(["localhost", "instance-data", "metadata"]);
const BLOCKED_HOST_SUFFIX = [".localhost", ".local", ".internal", ".home.arpa"];

/** IPv4 em faixa reservada/privada — bloqueado (SSRF). */
function ipv4Blocked(ip) {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = p;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10/8
  if (a === 127) return true; // 127/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254/16 (link-local + metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2/24 (documentação)
  if (a === 192 && b === 168) return true; // 192.168/16
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100/24 (documentação)
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113/24 (documentação)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64/10 (CGNAT)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18/15
  if (a >= 224) return true; // multicast + reservado + broadcast
  return false;
}

/** Expande IPv6 (com "::" e IPv4 embutido) em 8 grupos hex. */
function expandIpv6(ip) {
  let s = ip.toLowerCase();
  const v4 = s.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4) {
    const n = v4[1].split(".").map(Number);
    const hi = ((n[0] << 8) | n[1]).toString(16);
    const lo = ((n[2] << 8) | n[3]).toString(16);
    s = s.slice(0, v4.index) + hi + ":" + lo;
  }
  const [head, tail] = s.split("::");
  const h = head ? head.split(":").filter(Boolean) : [];
  const t = tail ? tail.split(":").filter(Boolean) : [];
  const fill = 8 - h.length - t.length;
  if (fill < 0) return null;
  const groups = s.includes("::") ? [...h, ...new Array(fill).fill("0"), ...t] : h;
  if (groups.length !== 8) return null;
  const nums = groups.map((g) => parseInt(g, 16));
  return nums.some((n) => !Number.isInteger(n) || n < 0 || n > 0xffff) ? null : nums;
}

/** IPv6 local/privado — bloqueado (SSRF). */
function ipv6Blocked(ip) {
  const g = expandIpv6(ip);
  if (!g) return true;
  const [a, b] = g;
  if (g.every((x) => x === 0)) return true; // :: (não especificado)
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true; // ::1
  if ((a & 0xfe00) === 0xfc00) return true; // fc00::/7 (ULA)
  if ((a & 0xffc0) === 0xfe80) return true; // fe80::/10 (link-local)
  if ((a & 0xff00) === 0xff00) return true; // ff00::/8 (multicast)
  if (a === 0x2001 && b === 0x0db8) return true; // 2001:db8::/32 (documentação)
  if (a === 0x2001 && b === 0x0000) return true; // 2001::/32 (Teredo, embute IPv4)
  if (a === 0x0100 && b === 0 && g[2] === 0 && g[3] === 0) return true; // 100::/64 (discard)
  const v4 = (hi, lo) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0xffff) {
    return ipv4Blocked(v4(g[6], g[7])); // ::ffff:a.b.c.d
  }
  if (a === 0x64 && b === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
    return ipv4Blocked(v4(g[6], g[7])); // 64:ff9b::/96 (NAT64)
  }
  return false;
}

function ipBlocked(address) {
  return net.isIPv4(address) ? ipv4Blocked(address) : ipv6Blocked(address);
}

/**
 * Resolve o host UMA vez e valida TODOS os endereços. Devolve os endereços
 * validados pra conexão pinada — quem chama NÃO resolve de novo.
 * Um único endereço privado na resposta já barra o host inteiro (senão o
 * cliente poderia escolher justamente o endereço interno).
 */
async function resolvePublic(hostname, lookup) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (BLOCKED_HOSTS.has(h)) return { ok: false, error: "blocked_host" };
  if (BLOCKED_HOST_SUFFIX.some((s) => h.endsWith(s))) return { ok: false, error: "blocked_host" };
  if (net.isIP(h)) {
    return ipBlocked(h)
      ? { ok: false, error: "blocked_ip" }
      : { ok: true, addrs: [{ address: h, family: net.isIPv4(h) ? 4 : 6 }] };
  }
  let addrs;
  try {
    addrs = await lookup(h);
  } catch {
    return { ok: false, error: "dns_failed" };
  }
  if (!addrs || !addrs.length) return { ok: false, error: "dns_failed" };
  for (const a of addrs) {
    if (!net.isIP(a.address) || ipBlocked(a.address)) return { ok: false, error: "blocked_ip" };
  }
  return { ok: true, addrs };
}

/** GET conectado direto no IP validado; hostname só no Host e no SNI. */
function pinnedRequestOnce(url, addr, signal) {
  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === "https:";
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    const req = (isHttps ? https : http).request(
      {
        host: addr.address,
        family: addr.family,
        port: url.port ? Number(url.port) : isHttps ? 443 : 80,
        path: url.pathname + url.search,
        method: "GET",
        signal,
        // SNI + verificação do certificado pelo NOME original (nunca pelo IP);
        // pra IP literal, o certificado precisa valer pro próprio IP
        servername: net.isIP(hostname) ? undefined : hostname,
        headers: {
          host: url.host,
          // user-agent de browser comum: alguns CDNs recusam clientes genéricos
          "user-agent": BROWSER_UA,
          accept: "image/*,*/*;q=0.8",
          "accept-encoding": "gzip, deflate, br",
        },
      },
      (res) => {
        resolve({
          status: res.statusCode ?? 0,
          headers: {
            get: (name) => {
              const v = res.headers[String(name).toLowerCase()];
              return Array.isArray(v) ? v.join(", ") : (v ?? null);
            },
          },
          /** lê o corpo com teto DURANTE o stream (chunked não estoura a RAM) */
          readBody: (limit) =>
            new Promise((resBody, rejBody) => {
              // o fetch antigo descomprimia sozinho; aqui o teto vale pro
              // corpo JÁ descomprimido (gzip de imagem não vira bomba)
              const enc = String(res.headers["content-encoding"] ?? "").toLowerCase();
              const decoder =
                enc === "gzip" || enc === "x-gzip"
                  ? zlib.createGunzip()
                  : enc === "deflate"
                    ? zlib.createInflate()
                    : enc === "br"
                      ? zlib.createBrotliDecompress()
                      : null;
              const stream = decoder ? res.pipe(decoder) : res;
              const chunks = [];
              let total = 0;
              stream.on("data", (chunk) => {
                total += chunk.length;
                if (total > limit) {
                  const err = new Error("too_large");
                  err.code = "too_large";
                  req.destroy();
                  rejBody(err);
                  return;
                }
                chunks.push(chunk);
              });
              stream.on("end", () => resBody(Buffer.concat(chunks)));
              stream.on("error", rejBody);
              res.on("error", rejBody);
            }),
          discard: () => {
            res.destroy();
            req.destroy();
          },
        });
      }
    );
    req.on("error", reject);
    req.end();
  });
}

/** Tenta cada endereço validado até um conectar (erro antes da resposta). */
async function pinnedRequest({ url, ip, family, addrs, signal }) {
  const list = addrs && addrs.length ? addrs : [{ address: ip, family }];
  let lastErr;
  for (const addr of list) {
    try {
      return await pinnedRequestOnce(url, addr, signal);
    } catch (err) {
      lastErr = err;
      if (signal && signal.aborted) throw err;
    }
  }
  throw lastErr;
}

// costura de teste: DNS e transporte injetáveis (produção usa os reais)
const realDeps = {
  lookup: (h) => dns.lookup(h, { all: true }),
  request: pinnedRequest,
};
let deps = realDeps;

async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  if (req.method !== "GET") {
    res.status(405).json({ ok: false, error: "method" });
    return;
  }

  const raw = String((req.query && req.query.u) ?? "");
  let target;
  try {
    target = new URL(raw);
  } catch {
    res.status(400).json({ ok: false, error: "bad_url" });
    return;
  }
  if (target.protocol !== "http:" && target.protocol !== "https:") {
    res.status(400).json({ ok: false, error: "bad_protocol" });
    return;
  }
  if (target.username || target.password) {
    res.status(400).json({ ok: false, error: "bad_url" });
    return;
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    // redirect MANUAL: cada salto resolve+valida e conecta PINADO no IP
    // validado daquele salto — redirect público não vira ponte pra rede
    // interna, e rebinding não troca o destino entre checar e conectar.
    let current = target;
    let upstream = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const check = await resolvePublic(current.hostname, deps.lookup);
      if (!check.ok) {
        res.status(400).json({ ok: false, error: check.error });
        return;
      }
      if (ctrl.signal.aborted) {
        const err = new Error("abortado");
        err.name = "AbortError";
        throw err;
      }
      upstream = await deps.request({
        url: current,
        ip: check.addrs[0].address,
        family: check.addrs[0].family,
        addrs: check.addrs,
        signal: ctrl.signal,
      });
      if (!REDIRECT_CODES.includes(upstream.status)) break;
      const loc = upstream.headers.get("location");
      upstream.discard();
      if (!loc) {
        res.status(502).json({ ok: false, error: "bad_redirect" });
        return;
      }
      let next;
      try {
        next = new URL(loc, current);
      } catch {
        res.status(502).json({ ok: false, error: "bad_redirect" });
        return;
      }
      if (next.protocol !== "http:" && next.protocol !== "https:") {
        res.status(400).json({ ok: false, error: "bad_protocol" });
        return;
      }
      if (next.username || next.password) {
        res.status(400).json({ ok: false, error: "bad_url" });
        return;
      }
      current = next;
      upstream = null;
    }
    if (!upstream) {
      res.status(502).json({ ok: false, error: "too_many_redirects" });
      return;
    }

    const type = String(upstream.headers.get("content-type") ?? "");
    if (upstream.status < 200 || upstream.status >= 300) {
      upstream.discard();
      res.status(502).json({ ok: false, error: "upstream_" + upstream.status });
      return;
    }
    if (!type.startsWith("image/")) {
      upstream.discard();
      res.status(415).json({ ok: false, error: "not_image", contentType: type });
      return;
    }
    const len = Number(upstream.headers.get("content-length") ?? 0);
    if (len > MAX_BYTES) {
      upstream.discard();
      res.status(413).json({ ok: false, error: "too_large" });
      return;
    }

    const buf = await upstream.readBody(MAX_BYTES);
    res.setHeader("Content-Type", type);
    res.setHeader("Cache-Control", "public, max-age=86400");
    // SVG com script não executa na origem; imagem em <img>/blob não muda
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-GC-Origin", current.hostname);
    res.status(200).send(buf);
  } catch (err) {
    if (err && err.code === "too_large") {
      res.status(413).json({ ok: false, error: "too_large" });
      return;
    }
    const name = String((err && err.name) ?? "");
    const code = name === "AbortError" ? "timeout" : "fetch_failed";
    res.status(502).json({ ok: false, error: code });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = handler;
module.exports._internals = {
  ipv4Blocked,
  ipv6Blocked,
  resolvePublic,
  pinnedRequest,
  setDepsForTests(next) {
    deps = next ?? realDeps;
  },
};
