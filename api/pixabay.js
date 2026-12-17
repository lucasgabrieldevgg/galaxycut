// GalaxyCut — proxy Pixabay (Vercel serverless), OPT-IN do usuário.
//
// A chave do app (env PIXABAY_KEY) NUNCA vai pro navegador: o cliente chama
// /api/pixabay?type=image|video&q=...&page=1 e só recebe os resultados.
// Sem PIXABAY_KEY configurada, degrada com 503 pixabay_not_configured e a
// UI avisa (as outras fontes seguem respondendo).
//
// Limite DINÂMICO JUSTO (Pixabay: 100 req/60s por chave + cache 24h):
//  - teto global de upstream: 90/min (margem sob os 100 da Pixabay);
//  - por pessoa: floor(90 / pessoas ativas no minuto), teto 30, mínimo 1
//    (1–3 pessoas → 30 cada; 4 → 22; 10 → 9; 90+ → 1). Número quebrado
//    arredonda PRA BAIXO, então a soma nunca passa do teto global;
//  - mais de 90 pessoas: quem ainda NÃO usou no minuto entra na fila com
//    prioridade — no minuto seguinte as vagas são reservadas pra fila
//    antes de quem já usou repetir (ninguém fica sem vez);
//  - cache de 24h NÃO gasta cota: busca repetida responde do cache sem
//    contar pra pessoa, pro global nem pras "pessoas ativas";
//  - 429 devolve retryAfter (segundos reais até liberar) pra UI mostrar
//    a espera e ensinar a pegar a chave própria.
// Estado em memória da instância (serverless): instâncias diferentes têm
// contadores próprios — o teto de 90 com margem absorve isso na prática.

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const GLOBAL_LIMIT = 90; // chamadas upstream/min (Pixabay permite 100)
const PER_USER_CAP = 30; // teto por pessoa mesmo sozinha
const WINDOW_MS = 60 * 1000;
const QUEUE_TTL_MS = 2 * WINDOW_MS; // prioridade da fila vale pro minuto seguinte
const TIMEOUT_MS = 9000;

const cache = new Map(); // chave -> { at, body }
const ipHits = new Map(); // ip -> [timestamps upstream]
const queue = new Map(); // ip -> queuedAt (quem não usou e ficou esperando)
let globalHits = []; // timestamps upstream

/** Matemática do limite justo: floor(90/ativos), teto 30, mínimo 1. */
function fairAllowance(activeUsers) {
  const active = Math.max(1, Math.floor(activeUsers) || 1);
  return Math.max(1, Math.min(PER_USER_CAP, Math.floor(GLOBAL_LIMIT / active)));
}

function prune(list, now) {
  return list.filter((t) => now - t < WINDOW_MS);
}

/** Segundos (1–60) até o hit mais antigo sair da janela. */
function retryAfterSec(hits, now) {
  if (!hits.length) return 1;
  const oldest = Math.min(...hits);
  return Math.max(1, Math.min(60, Math.ceil((oldest + WINDOW_MS - now) / 1000)));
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
  const ip = clientIp(req);

  // CACHE PRIMEIRO: busca repetida não gasta cota de ninguém.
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

  // ---- limite dinâmico justo ----
  // limpa janela/fila vencidas e monta o conjunto de pessoas ativas
  for (const [who, hits] of ipHits) {
    const alive = prune(hits, now);
    if (alive.length) ipHits.set(who, alive);
    else ipHits.delete(who);
  }
  for (const [who, at] of queue) {
    if (now - at >= QUEUE_TTL_MS) queue.delete(who);
  }
  globalHits = prune(globalHits, now);

  const active = new Set([...ipHits.keys(), ...queue.keys(), ip]);
  const allowance = fairAllowance(active.size);
  const used = (ipHits.get(ip) ?? []).length;
  // fila de quem ainda não usou neste minuto (prioridade sobre repetição)
  const queuedWaiting = [...queue.keys()].filter((who) => who !== ip && !(ipHits.get(who)?.length));

  const deny = (queuedFlag) => {
    const retryAfter = retryAfterSec(globalHits.length ? globalHits : (ipHits.get(ip) ?? []), now);
    res.setHeader("Retry-After", String(retryAfter));
    res.status(429).json({
      ok: false,
      error: "rate_limited",
      retryAfter,
      allowance,
      activeUsers: active.size,
      used,
      queued: queuedFlag,
    });
  };

  if (used >= allowance) {
    // já usou a parte justa dela neste minuto
    deny(false);
    return;
  }
  if (globalHits.length >= GLOBAL_LIMIT) {
    // teto global cheio: quem não usou entra na fila com prioridade
    if (used === 0 && !queue.has(ip)) queue.set(ip, now);
    deny(used === 0);
    return;
  }
  if (!queue.has(ip) && queuedWaiting.length > 0 && GLOBAL_LIMIT - globalHits.length <= queuedWaiting.length) {
    // reserva as últimas vagas pra fila: quem esperou passa na frente de
    // quem chegou depois (repetindo ou estreando neste minuto)
    deny(false);
    return;
  }

  // liberado: registra o uso ANTES do upstream (falha também gastou a vez)
  queue.delete(ip);
  const hits = ipHits.get(ip) ?? [];
  hits.push(now);
  ipHits.set(ip, hits);
  if (ipHits.size > 5000) ipHits.clear(); // memória de instância não cresce sem fim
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
    const body = {
      ok: true,
      total: data.totalHits ?? data.total ?? 0,
      hits: data.hits ?? [],
      quota: { allowance, activeUsers: active.size, used: used + 1 },
    };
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
    queue.clear();
    globalHits = [];
  },
  fairAllowance,
  PER_USER_CAP,
  GLOBAL_LIMIT,
};
