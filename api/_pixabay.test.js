// Proxy Pixabay: opt-in via servidor — chave só no env, cache 24h que não
// gasta cota, limite dinâmico justo floor(90/ativos) teto 30 mínimo 1,
// fila com prioridade pra quem não usou, degradação sem chave.
// Fetch stubado, sem rede.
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
// termo único por chamada (cache não mascara o limite)
let seq = 0;
const fresh = (ip) => call({ type: "image", q: `termo-${seq++}` }, ip);

let fetchCalls;
let nowMs;
beforeEach(() => {
  handler._internals.resetForTests();
  fetchCalls = [];
  nowMs = 1_000_000;
  seq = 0;
  handler._internals.setDepsForTests({
    now: () => nowMs,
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

  it("cache NÃO gasta cota: 60 buscas repetidas passam, upstream só 1x", async () => {
    process.env.PIXABAY_KEY = "k";
    for (let i = 0; i < 60; i++) {
      const res = await call({ type: "image", q: "galaxy" }, "9.9.9.9");
      expect(res.statusCode).toBe(200);
    }
    expect(fetchCalls).toHaveLength(1);
    // e a pessoa ainda tem a cota inteira pra termos novos
    const res = await fresh("9.9.9.9");
    expect(res.statusCode).toBe(200);
    expect(res.body.quota.used).toBe(2); // 1 do galaxy + esta
  });

  it("parâmetros inválidos são 400", async () => {
    process.env.PIXABAY_KEY = "k";
    expect((await call({ type: "audio", q: "x" })).statusCode).toBe(400);
    expect((await call({ type: "image", q: "  " })).statusCode).toBe(400);
  });
});

describe("matemática do limite justo", () => {
  const f = handler._internals.fairAllowance;
  it("floor(90/ativos) com teto 30 e mínimo 1", () => {
    expect(f(1)).toBe(30); // sozinha: teto, não 90
    expect(f(2)).toBe(30);
    expect(f(3)).toBe(30);
    expect(f(4)).toBe(22); // 90/4 = 22,5 → 22
    expect(f(9)).toBe(10);
    expect(f(10)).toBe(9);
    expect(f(45)).toBe(2);
    expect(f(90)).toBe(1);
    expect(f(91)).toBe(1); // mínimo 1 mesmo passando de 90
    expect(f(200)).toBe(1);
  });
  it("a soma das partes nunca passa do teto global", () => {
    for (let active = 1; active <= 300; active++) {
      expect(Math.min(active * f(active), 90)).toBeLessThanOrEqual(90);
      if (active <= 90) expect(active * f(active)).toBeLessThanOrEqual(90);
    }
  });
});

describe("limite dinâmico na prática", () => {
  it("sozinha a pessoa tem teto 30/min; a 31ª é 429 com espera, outra pessoa passa", async () => {
    process.env.PIXABAY_KEY = "k";
    for (let i = 0; i < 30; i++) expect((await fresh("9.9.9.9")).statusCode).toBe(200);
    const blocked = await fresh("9.9.9.9");
    expect(blocked.statusCode).toBe(429);
    expect(blocked.body.error).toBe("rate_limited");
    expect(blocked.body.allowance).toBe(30);
    expect(blocked.body.retryAfter).toBeGreaterThan(0);
    expect(blocked.body.retryAfter).toBeLessThanOrEqual(60);
    expect(blocked.headers["Retry-After"]).toBe(String(blocked.body.retryAfter));
    const other = await fresh("8.8.8.8");
    expect(other.statusCode).toBe(200);
  });

  it("quando mais gente chega, a parte de cada um encolhe (4 pessoas → 22)", async () => {
    process.env.PIXABAY_KEY = "k";
    for (let i = 0; i < 10; i++) await fresh("a"); // A usa 10 sozinha
    await fresh("b"); await fresh("c"); await fresh("d"); // agora são 4 ativas
    // parte justa = 22; A já usou 10, pode mais 12
    for (let i = 0; i < 12; i++) expect((await fresh("a")).statusCode).toBe(200);
    const blocked = await fresh("a");
    expect(blocked.statusCode).toBe(429);
    expect(blocked.body.allowance).toBe(22);
    expect(blocked.body.activeUsers).toBe(4);
    // B, que usou pouco, continua passando
    expect((await fresh("b")).statusCode).toBe(200);
  });

  it("10 pessoas ativas → 9 buscas pra cada uma", async () => {
    process.env.PIXABAY_KEY = "k";
    for (let p = 0; p < 10; p++) await fresh(`p${p}`); // 10 ativas
    for (let i = 0; i < 8; i++) expect((await fresh("p0")).statusCode).toBe(200); // total 9
    const blocked = await fresh("p0");
    expect(blocked.statusCode).toBe(429);
    expect(blocked.body.allowance).toBe(9);
  });

  it("janela desliza: depois de 60s a cota volta", async () => {
    process.env.PIXABAY_KEY = "k";
    for (let i = 0; i < 30; i++) await fresh("9.9.9.9");
    expect((await fresh("9.9.9.9")).statusCode).toBe(429);
    nowMs += 61_000;
    expect((await fresh("9.9.9.9")).statusCode).toBe(200);
  });
});

describe("fila: mais gente que vagas", () => {
  it("90 pessoas enchem o minuto; a 91ª (não usou) entra na fila com espera", async () => {
    process.env.PIXABAY_KEY = "k";
    for (let p = 0; p < 90; p++) expect((await fresh(`p${p}`)).statusCode).toBe(200);
    const queued = await fresh("p90");
    expect(queued.statusCode).toBe(429);
    expect(queued.body.queued).toBe(true);
    expect(queued.body.used).toBe(0);
    expect(queued.body.retryAfter).toBeGreaterThan(0);
    // quem já usou também espera, mas sem prioridade de fila
    const repeat = await fresh("p0");
    expect(repeat.statusCode).toBe(429);
    expect(repeat.body.queued).toBe(false);
    expect(fetchCalls).toHaveLength(90); // nunca passou do teto global
  });

  it("no minuto seguinte a vaga é reservada pra fila antes de quem já usou repetir", async () => {
    process.env.PIXABAY_KEY = "k";
    for (let p = 0; p < 90; p++) await fresh(`p${p}`);
    await fresh("esperando"); // entra na fila
    nowMs += 61_000; // janela vira; a fila continua valendo
    // quem já usou pode buscar, mas as últimas vagas ficam pra fila:
    // 89 repetições passam, a 90ª é barrada pra guardar o lugar
    for (let i = 0; i < 89; i++) expect((await fresh(`p${i}`)).statusCode).toBe(200);
    const barred = await fresh("p89");
    expect(barred.statusCode).toBe(429);
    // e quem estava na fila consegue a vaga reservada
    const served = await fresh("esperando");
    expect(served.statusCode).toBe(200);
  });

  it("fila vencida (2 min sem voltar) perde a prioridade", async () => {
    process.env.PIXABAY_KEY = "k";
    for (let p = 0; p < 90; p++) await fresh(`p${p}`);
    await fresh("sumiu");
    nowMs += 121_000;
    // sem reserva: 90 pessoas novas enchem o minuto normalmente
    for (let p = 0; p < 90; p++) expect((await fresh(`n${p}`)).statusCode).toBe(200);
  });
});
