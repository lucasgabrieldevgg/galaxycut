// GalaxyCut — proxy Pixabay (Vercel serverless), OPT-IN do usuário.
//
// A chave do app (env PIXABAY_KEY) NUNCA vai pro navegador: o cliente chama
// /api/pixabay?type=image|video&q=...&page=1 e só recebe os resultados.
// Sem PIXABAY_KEY configurada, degrada com 503 pixabay_not_configured e a
// UI avisa (as outras fontes seguem respondendo).
//
// Limites (Pixabay: 100 req/60s por chave + cache de 24h obrigatório):
//  - cache em memória de 24h por (tipo, termo, página) + Cache-Control
//    s-maxage=86400 pra CDN segurar a mesma resposta;
//  - rate-limit por IP: 20 buscas/min (cache não conta pro upstream, mas
//    conta pro IP — ninguém sozinho gasta a cota de todo mundo);
//  - teto global de upstream: 90/min (margem sob os 100 da Pixabay);
//  - só GET, termo ≤100 chars, página 1–10, safesearch sempre ligado.

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const IP_LIMIT = 20; // buscas/min por IP
const GLOBAL_LIMIT = 90; // chamadas upstream/min (Pixabay permite 100)
const WINDOW_MS = 60 * 1000;
const TIMEOUT_MS = 9000;

const cache = new Map(); // chave -> { at, body }
const ipHits = new Map(); // ip -> [timestamps]
let globalHits = []; // timestamps upstream

function prune(list, now) {
  return list.filter((t) => now - t < WINDOW_MS);
}

function clientIp(req) {
  const fwd = req.headers && (req.headers["x-forwarded-for"] || req.headers["X-Forwarded-For"]);
  if (fwd) return String(Array.isArray(fwd) ? fwd[0] : fwd).split(",")[0].trim();
  return (req.socket && req.socket.remoteAddress) || "unknown";
}

// costura de teste: fetch e relógio injetáveis (produção usa os reais)
const realDeps = { fetch: (...a) => fetch(...a), now: () => Date.now() };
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

  const q = String((req.query && req.query.q) ?? "").trim().slice(0, 100);
  const type = String((req.query && req.query.type) ?? "image");
  const page = Math.max(1, Math.min(10, parseInt(String((req.query && req.query.page) ?? "1"), 10) || 1));
  if (!q || (type !== "image" && type !== "video")) {
    res.status(400).json({ ok: false, error: "bad_params" });
    return;
  }

  const now = deps.now();
  // rate-limit por IP (antes do cache: martelar o proxy também conta)
  const ip = clientIp(req);
  const hits = prune(ipHits.get(ip) ?? [], now);
  if (hits.length >= IP_LIMIT) {
    res.setHeader("Retry-After", "60");
    res.status(429).json({ ok: false, error: "rate_limited" });
    return;
  }
  hits.push(now);
  ipHits.set(ip, hits);
  if (ipHits.size > 5000) ipHits.clear(); // memória de instância não cresce sem fim

  const cacheKey = `${type}|${q.toLowerCase()}|${page}`;
  const cached = cache.get(cacheKey);
  if (cached && now - cached.at < CACHE_TTL_MS) {
    res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=3600");
    res.setHeader("X-GC-Cache", "hit");
    res.status(200).json({ ...cached.body, cached: true });
    return;
  }

  const key = process.env.PIXABAY_KEY;
  if (!key) {
    // degrada sem quebrar: a UI mostra o aviso e as outras fontes respondem
    res.status(503).json({ ok: false, error: "pixabay_not_configured" });
    return;
  }

  globalHits = prune(globalHits, now);
  if (globalHits.length >= GLOBAL_LIMIT) {
    res.setHeader("Retry-After", "60");
    res.status(429).json({ ok: false, error: "rate_limited" });
    return;
  }
  globalHits.push(now);

  const upstream =
    type === "video"
      ? `https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&per_page=20&page=${page}&safesearch=true`
      : `https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&image_type=all&per_page=20&page=${page}&safesearch=true`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await deps.fetch(upstream, { signal: ctrl.signal });
    if (!r.ok) {
      res.status(502).json({ ok: false, error: "upstream_" + r.status });
      return;
    }
    const data = await r.json();
    const body = { ok: true, total: data.totalHits ?? data.total ?? 0, hits: data.hits ?? [] };
    cache.set(cacheKey, { at: now, body });
    if (cache.size > 2000) cache.delete(cache.keys().next().value);
    res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=3600");
    res.setHeader("X-GC-Cache", "miss");
    res.status(200).json(body);
  } catch (err) {
    const code = err && err.name === "AbortError" ? "timeout" : "fetch_failed";
    res.status(502).json({ ok: false, error: code });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = handler;
module.exports._internals = {
  setDepsForTests(next) {
    deps = next ?? realDeps;
  },
  resetForTests() {
    cache.clear();
    ipHits.clear();
    globalHits = [];
  },
  IP_LIMIT,
  GLOBAL_LIMIT,
};
