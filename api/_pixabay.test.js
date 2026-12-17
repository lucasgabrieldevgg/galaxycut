// Proxy Pixabay: opt-in via servidor — chave só no env, cache 24h,
// rate-limit por IP e degradação sem chave. Fetch stubado, sem rede.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import handler from "./pixabay.js";

function fakeRes() {
  const r = { statusCode: 0, body: null, headers: {} };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.status = (c) => { r.statusCode = c; return r; };
  r.json = (b) => { r.body = b; return r; };
  r.end = () => r;
  return r;
}

const call = async (query, ip = "1.2.3.4") => {
  const res = fakeRes();
  await handler({ method: "GET", query, headers: { "x-forwarded-for": ip } }, res);
  return res;
};

let fetchCalls;
beforeEach(() => {
  handler._internals.resetForTests();
  fetchCalls = [];
  handler._internals.setDepsForTests({
    now: () => 1_000_000,
    fetch: async (url) => {
      fetchCalls.push(url);
      return { ok: true, status: 200, json: async () => ({ totalHits: 2, hits: [{ id: 1 }, { id: 2 }] }) };
    },
  });
});
afterEach(() => {
  handler._internals.setDepsForTests(null);
  delete process.env.PIXABAY_KEY;
});

describe("pixabay proxy", () => {
  it("sem PIXABAY_KEY degrada 503 pixabay_not_configured (sem chamar upstream)", async () => {
    const res = await call({ type: "image", q: "galaxy" });
    expect(res.statusCode).toBe(503);
    expect(res.body.error).toBe("pixabay_not_configured");
    expect(fetchCalls).toHaveLength(0);
  });

  it("com chave busca no upstream com a chave SÓ no servidor e devolve hits", async () => {
    process.env.PIXABAY_KEY = "segredo-do-servidor";
    const res = await call({ type: "video", q: "apollo", page: "2" });
    expect(res.statusCode).toBe(200);
    expect(res.body.hits).toHaveLength(2);
    expect(fetchCalls[0]).toContain("pixabay.com/api/videos/");
    expect(fetchCalls[0]).toContain("key=segredo-do-servidor");
    expect(JSON.stringify(res.body)).not.toContain("segredo-do-servidor");
  });

  it("cache 24h: segunda busca igual não chama upstream de novo", async () => {
    process.env.PIXABAY_KEY = "k";
    await call({ type: "image", q: "Galaxy" });
    const res = await call({ type: "image", q: "galaxy" });
    expect(res.statusCode).toBe(200);
    expect(res.body.cached).toBe(true);
    expect(fetchCalls).toHaveLength(1);
    expect(res.headers["Cache-Control"]).toContain("s-maxage=86400");
  });

  it("rate-limit por IP: 21ª busca no minuto é 429, outro IP passa", async () => {
    process.env.PIXABAY_KEY = "k";
    for (let i = 0; i < handler._internals.IP_LIMIT; i++) {
      await call({ type: "image", q: "galaxy" }, "9.9.9.9");
    }
    const blocked = await call({ type: "image", q: "galaxy" }, "9.9.9.9");
    expect(blocked.statusCode).toBe(429);
    expect(blocked.body.error).toBe("rate_limited");
    const other = await call({ type: "image", q: "galaxy" }, "8.8.8.8");
    expect(other.statusCode).toBe(200);
  });

  it("parâmetros inválidos são 400", async () => {
    process.env.PIXABAY_KEY = "k";
    expect((await call({ type: "audio", q: "x" })).statusCode).toBe(400);
    expect((await call({ type: "image", q: "  " })).statusCode).toBe(400);
  });
});
