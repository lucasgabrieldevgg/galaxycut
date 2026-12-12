// Proxy de imagem: URL inválida, bloqueio de rede interna (SSRF) e redirects
// seguros. O fetch é stubado — o teste não toca a rede.
import { afterEach, describe, expect, it, vi } from "vitest";
import handler from "./img-proxy.js";

function fakeRes() {
  const r = { statusCode: 0, body: null, headers: {} };
  r.setHeader = (k, v) => {
    r.headers[k] = v;
  };
  r.status = (c) => {
    r.statusCode = c;
    return r;
  };
  r.json = (b) => {
    r.body = b;
    return r;
  };
  r.send = (b) => {
    r.body = b;
    return r;
  };
  r.end = () => r;
  return r;
}

function fakeUpstream({ status = 200, type = "image/png", location = null, body = [1, 2, 3, 4], bodyError = null } = {}) {
  const headers = new Map();
  if (type) headers.set("content-type", type);
  if (location) headers.set("location", location);
  return {
    status,
    headers: { get: (k) => headers.get(k) ?? null },
    readBody: async () => {
      if (bodyError) throw bodyError;
      return Buffer.from(body);
    },
    discard: () => {},
  };
}

/** Transporte falso via costura de teste: DNS e conexão são injetados —
 *  nenhum teste toca a rede nem resolve nome de verdade. */
function stubTransport(request, lookup) {
  handler._internals.setDepsForTests({
    lookup: lookup ?? (async () => [{ address: "93.184.216.34", family: 4 }]),
    request,
  });
}

async function call(query, method = "GET") {
  const res = fakeRes();
  await handler({ method, query }, res);
  return res;
}

afterEach(() => {
  vi.unstubAllGlobals();
  handler._internals?.setDepsForTests(null);
});

describe("img-proxy — requisição", () => {
  it("recusa método diferente de GET", async () => {
    const res = await call({ u: "http://93.184.216.34/a.png" }, "POST");
    expect(res.statusCode).toBe(405);
  });

  it("recusa URL inválida", async () => {
    const res = await call({ u: "não é uma url" });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("bad_url");
  });

  it("recusa protocolo que não seja http/https", async () => {
    const res = await call({ u: "file:///etc/passwd" });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("bad_protocol");
  });
});

describe("img-proxy — proteção SSRF", () => {
  it("recusa loopback IPv4", async () => {
    const res = await call({ u: "http://127.0.0.1:8080/segredo.png" });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("blocked_ip");
  });

  it("recusa metadata da nuvem (link-local)", async () => {
    const res = await call({ u: "http://169.254.169.254/latest/meta-data/" });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("blocked_ip");
  });

  it("recusa rede privada (10/8, 172.16/12, 192.168/16)", async () => {
    for (const host of ["10.0.0.5", "172.20.1.1", "192.168.1.1", "203.0.113.7"]) {
      const res = await call({ u: `http://${host}/a.png` });
      expect(res.statusCode, host).toBe(400);
      expect(res.body.error, host).toBe("blocked_ip");
    }
  });

  it("recusa IPv6 loopback e local", async () => {
    for (const host of ["[::1]", "[fe80::1]", "[fc00::1]"]) {
      const res = await call({ u: `http://${host}/a.png` });
      expect(res.statusCode, host).toBe(400);
      expect(res.body.error, host).toBe("blocked_ip");
    }
  });

  it("recusa hostname local sem chegar no DNS", async () => {
    for (const host of ["localhost", "algo.localhost", "servidor.internal"]) {
      const res = await call({ u: `http://${host}/a.png` });
      expect(res.statusCode, host).toBe(400);
      expect(res.body.error, host).toBe("blocked_host");
    }
  });

  it("valida CADA salto de redirect (redirect público → privado é barrado)", async () => {
    const request = vi.fn(async () => fakeUpstream({ status: 302, location: "http://169.254.169.254/latest/meta-data/" }));
    stubTransport(request);
    const res = await call({ u: "http://93.184.216.34/a.png" });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("blocked_ip");
  });
});

describe("img-proxy — resposta", () => {
  it("devolve a imagem de host público", async () => {
    stubTransport(vi.fn(async () => fakeUpstream()));
    const res = await call({ u: "http://93.184.216.34/foto.png" });
    expect(res.statusCode).toBe(200);
    expect(res.headers["Content-Type"]).toBe("image/png");
    expect(Buffer.from(res.body).length).toBe(4);
  });

  it("recusa resposta que não é imagem", async () => {
    stubTransport(vi.fn(async () => fakeUpstream({ type: "text/html" })));
    const res = await call({ u: "http://93.184.216.34/pagina.html" });
    expect(res.statusCode).toBe(415);
    expect(res.body.error).toBe("not_image");
  });

  it("não segue redirect infinito", async () => {
    stubTransport(vi.fn(async () => fakeUpstream({ status: 302, location: "http://93.184.216.34/a.png" })));
    const res = await call({ u: "http://93.184.216.34/a.png" });
    expect(res.statusCode).toBe(502);
    expect(res.body.error).toBe("too_many_redirects");
  });
});

describe("img-proxy — DNS rebinding (pinagem de IP)", () => {
  it("resolve UMA vez e conecta no IP validado (2ª resolução privada nunca é usada)", async () => {
    // atacante com TTL 0: 1ª resposta pública, 2ª loopback. Se o proxy
    // resolvesse de novo na hora de conectar (fetch por hostname), cairia
    // no 127.0.0.1. Com pinagem, a conexão vai pro IP já validado.
    const lookup = vi
      .fn()
      .mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }])
      .mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
    const request = vi.fn(async () => fakeUpstream());
    stubTransport(request, lookup);
    const res = await call({ u: "http://rebind.exemplo.com/foto.png" });
    expect(res.statusCode).toBe(200);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0].ip).toBe("93.184.216.34");
    expect(request.mock.calls[0][0].url.hostname).toBe("rebind.exemplo.com");
  });

  it("hostname que resolve pra público E privado ao mesmo tempo é barrado", async () => {
    const request = vi.fn(async () => fakeUpstream());
    stubTransport(request, async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ]);
    const res = await call({ u: "http://misto.exemplo.com/foto.png" });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("blocked_ip");
    expect(request).not.toHaveBeenCalled();
  });

  it("redirect pra hostname que resolve pra rede privada é barrado no salto", async () => {
    const request = vi.fn(async () => fakeUpstream({ status: 302, location: "http://interno.exemplo.com/segredo.png" }));
    stubTransport(request, async (host) =>
      host === "interno.exemplo.com" ? [{ address: "192.168.1.10", family: 4 }] : [{ address: "93.184.216.34", family: 4 }]
    );
    const res = await call({ u: "http://publico.exemplo.com/foto.png" });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("blocked_ip");
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("redirect pra outro host público conecta pinado no IP DELE", async () => {
    const ips = [];
    const request = vi.fn(async ({ ip, url }) => {
      ips.push([url.hostname, ip]);
      return url.hostname === "cdn.exemplo.com"
        ? fakeUpstream()
        : fakeUpstream({ status: 302, location: "https://cdn.exemplo.com/foto.png" });
    });
    stubTransport(request, async (host) =>
      host === "cdn.exemplo.com" ? [{ address: "93.184.216.35", family: 4 }] : [{ address: "93.184.216.34", family: 4 }]
    );
    const res = await call({ u: "http://publico.exemplo.com/foto.png" });
    expect(res.statusCode).toBe(200);
    expect(ips).toEqual([
      ["publico.exemplo.com", "93.184.216.34"],
      ["cdn.exemplo.com", "93.184.216.35"],
    ]);
  });

  it("recusa URL com credenciais embutidas", async () => {
    const res = await call({ u: "http://usuario:senha@93.184.216.34/foto.png" });
    expect(res.statusCode).toBe(400);
  });

  it("corpo acima do teto durante a leitura vira 413 (sem bufferizar tudo)", async () => {
    const err = new Error("too_large");
    err.code = "too_large";
    stubTransport(vi.fn(async () => fakeUpstream({ bodyError: err })));
    const res = await call({ u: "http://93.184.216.34/foto.png" });
    expect(res.statusCode).toBe(413);
    expect(res.body.error).toBe("too_large");
  });

  it("SVG servido na origem não executa script (CSP sandbox + nosniff)", async () => {
    stubTransport(vi.fn(async () => fakeUpstream({ type: "image/svg+xml" })));
    const res = await call({ u: "http://93.184.216.34/desenho.svg" });
    expect(res.statusCode).toBe(200);
    expect(res.headers["Content-Security-Policy"]).toContain("sandbox");
    expect(res.headers["X-Content-Type-Options"]).toBe("nosniff");
  });

  it("transporte pinado real: conecta no IP e manda Host do hostname original", async () => {
    const http = require("node:http");
    let seenHost = null;
    const server = http.createServer((req, res) => {
      seenHost = req.headers.host;
      res.writeHead(200, { "content-type": "image/png" });
      res.end(Buffer.from([9, 8, 7]));
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    try {
      const port = server.address().port;
      const up = await handler._internals.pinnedRequest({
        url: new URL(`http://nome-que-nao-existe.invalid:${port}/foto.png`),
        ip: "127.0.0.1",
        family: 4,
      });
      expect(up.status).toBe(200);
      expect(seenHost).toBe(`nome-que-nao-existe.invalid:${port}`);
      expect([...(await up.readBody(1024))]).toEqual([9, 8, 7]);
      // teto de leitura: corpo maior que o limite é recusado no stream
      const up2 = await handler._internals.pinnedRequest({
        url: new URL(`http://nome-que-nao-existe.invalid:${port}/foto.png`),
        ip: "127.0.0.1",
        family: 4,
      });
      await expect(up2.readBody(2)).rejects.toMatchObject({ code: "too_large" });
    } finally {
      server.close();
    }
  });
});

describe("img-proxy — corpo comprimido do upstream", () => {
  it("descomprime gzip do CDN (paridade com o fetch antigo)", async () => {
    const http = require("node:http");
    const zlib = require("node:zlib");
    const server = http.createServer((req, res) => {
      res.writeHead(200, { "content-type": "image/png", "content-encoding": "gzip" });
      res.end(zlib.gzipSync(Buffer.from([1, 2, 3, 4, 5])));
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    try {
      const port = server.address().port;
      const up = await handler._internals.pinnedRequest({
        url: new URL(`http://cdn.invalid:${port}/foto.png`),
        ip: "127.0.0.1",
        family: 4,
      });
      expect([...(await up.readBody(1024))]).toEqual([1, 2, 3, 4, 5]);
    } finally {
      server.close();
    }
  });
});
