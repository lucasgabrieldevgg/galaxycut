// Testes do escolhedor de arquivo do Internet Archive (v9.2).
// O bug histórico: pegávamos o MAIOR arquivo (o original 4K de 3h) — o preview
// engasgava ("uma cena por minuto"). A regra agora é derivado LEVE primeiro.
import { afterEach, describe, expect, it, vi } from "vitest";
import { pickIaFile, pickNasaVideoFile, searchStock, type IaFile } from "./stockClient";

/** item típico: original 4K gigante + derivados h.264 do IA + sample trailer */
const BIG_ITEM: IaFile[] = [
  { name: "flying_austria_4k_original.mkv", format: "Matroska video", size: "48000000000", length: "12366.9" },
  { name: "flying_austria_4k.mp4", format: "h.264 IA", size: "1200000000", length: "12366.9" },
  { name: "flying_austria_4k_512kb.mp4", format: "512Kb MPEG4", size: "780000000", length: "12366.9" },
  { name: "flying_austria_4k_sample.mp4", format: "MPEG4", size: "9000000", length: "30.0" },
  { name: "flying_austria_4k.ogg", format: "Ogg Video", size: "300000000", length: "12366.9" },
];

describe("pickIaFile (vídeo)", () => {
  it("prefere o DERIVADO leve (512Kb) ao original 4K gigante", () => {
    const pick = pickIaFile(BIG_ITEM, "video");
    expect(pick?.name).toBe("flying_austria_4k_512kb.mp4");
  });

  it("ignora samples/trailers de 30s mesmo sendo menores", () => {
    const pick = pickIaFile(BIG_ITEM, "video");
    expect(pick?.name).not.toContain("sample");
  });

  it("sem derivado: escolhe o menor mp4/webm com tamanho decente", () => {
    const files: IaFile[] = [
      { name: "original.mkv", format: "Matroska", size: "9000000000" },
      { name: "video.mp4", format: "MPEG4", size: "90000000" },
      { name: "big.mp4", format: "MPEG4", size: "500000000" },
    ];
    expect(pickIaFile(files, "video")?.name).toBe("video.mp4");
  });

  it("v9.4: só tem mkv? → null (antes alimentava o player com arquivo que o browser não decodifica → prévia preta em 0:00)", () => {
    const files: IaFile[] = [
      { name: "a.mkv", size: "9000000000" },
      { name: "b.mkv", size: "2000000000" },
    ];
    expect(pickIaFile(files, "video")).toBeNull();
  });

  it("sem nenhum arquivo utilizável → null (sem crash)", () => {
    expect(pickIaFile([], "video")).toBeNull();
    expect(pickIaFile([{ name: "only.txt", size: "10" }], "video")).toBeNull();
  });
});

describe("pickIaFile (áudio)", () => {
  it("pega o menor mp3 com pelo menos ~1min (não o FLAC de 500 MB)", () => {
    const files: IaFile[] = [
      { name: "album.flac", format: "Flac", size: "500000000", length: "3600" },
      { name: "track_128kb.mp3", format: "MP3", size: "58000000", length: "3600" },
      { name: "track_64kb.mp3", format: "MP3", size: "29000000", length: "3600" },
    ];
    expect(pickIaFile(files, "audio")?.name).toBe("track_64kb.mp3");
  });

  it("mp3 minúsculo demais (sample) é ignorado em favor do completo", () => {
    const files: IaFile[] = [
      { name: "preview_sample.mp3", format: "MP3", size: "20000", length: "2" },
      { name: "track.mp3", format: "MP3", size: "4800000", length: "300" },
    ];
    expect(pickIaFile(files, "audio")?.name).toBe("track.mp3");
  });

  it("só lossless? escolhe o menor mesmo assim", () => {
    const files: IaFile[] = [
      { name: "a.wav", size: "90000000" },
      { name: "b.flac", size: "30000000" },
    ];
    expect(pickIaFile(files, "audio")?.name).toBe("b.flac");
  });
});

describe("pickNasaVideoFile", () => {
  const files = [
    "https://images-assets.nasa.gov/video/X/X~orig.mp4",
    "https://images-assets.nasa.gov/video/X/X.srt",
    "https://images-assets.nasa.gov/video/X/X~mobile.mp4",
    "https://images-assets.nasa.gov/video/X/X~preview.mp4",
    "https://images-assets.nasa.gov/video/X/X~thumb.jpg",
  ];
  it("prefere o preview leve ao orig gigante", () => {
    expect(pickNasaVideoFile(files)).toContain("~preview.mp4");
  });
  it("sem preview, pega o mobile", () => {
    expect(pickNasaVideoFile(files.filter((f) => !f.includes("preview")))).toContain("~mobile.mp4");
  });
  it("só orig? usa ele; sem mp4 → null", () => {
    expect(pickNasaVideoFile(["https://x/a~orig.mp4"])).toContain("~orig.mp4");
    expect(pickNasaVideoFile(["https://x/a.jpg", "https://x/b.srt"])).toBeNull();
    expect(pickNasaVideoFile([])).toBeNull();
  });
});

describe("Pixabay opt-in (proxy do app)", () => {
  afterEach(() => vi.unstubAllGlobals());

  function mockFetch(pixabay: { status: number; body: unknown }) {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(String(url));
      if (String(url).startsWith("/api/pixabay")) {
        return { ok: pixabay.status < 300, status: pixabay.status, json: async () => pixabay.body };
      }
      // outras fontes: resposta vazia genérica (cada uma degrada sozinha)
      return { ok: true, status: 200, json: async () => ({ results: [], hits: [], objectIDs: [], data: [], query: { pages: {} }, collection: { items: [] } }) };
    });
    return urls;
  }

  it("desmarcado (padrão): Pixabay nem é chamado", async () => {
    const urls = mockFetch({ status: 200, body: { ok: true, hits: [] } });
    const { sources } = await searchStock({ q: "galaxy", type: "image" });
    expect(urls.some((u) => u.includes("pixabay"))).toBe(false);
    expect(sources.some((x) => x.name === "Pixabay")).toBe(false);
  });

  it("marcado: busca pelo proxy /api/pixabay e mapeia os hits", async () => {
    const urls = mockFetch({
      status: 200,
      body: { ok: true, hits: [{ id: 7, tags: "galaxy stars", webformatURL: "https://cdn/pb7.jpg", largeImageURL: "https://cdn/pb7-big.jpg", imageWidth: 1920, imageHeight: 1080, user: "ana" }] },
    });
    const { results, sources } = await searchStock({ q: "galaxy", type: "image", pixabayOptIn: true });
    expect(urls.some((u) => u.startsWith("/api/pixabay?type=image"))).toBe(true);
    expect(results.some((r) => r.provider === "Pixabay" && r.url.includes("pb7-big"))).toBe(true);
    expect(sources.find((x) => x.name === "Pixabay")?.ok).toBe(true);
  });

  it("429 limite justo: note rate_limited com espera e fila pra UI mostrar", async () => {
    mockFetch({ status: 429, body: { ok: false, error: "rate_limited", retryAfter: 42, queued: true, allowance: 1, activeUsers: 120 } });
    const { sources } = await searchStock({ q: "galaxy", type: "image", pixabayOptIn: true });
    const pb = sources.find((x) => x.name === "Pixabay");
    expect(pb?.ok).toBe(false);
    expect(pb?.note).toBe("rate_limited");
    expect(pb?.retryAfter).toBe(42);
    expect(pb?.queued).toBe(true);
  });

  it("sem chave no servidor: degrada com note pixabay_not_configured, busca segue", async () => {
    mockFetch({ status: 503, body: { ok: false, error: "pixabay_not_configured" } });
    const { sources } = await searchStock({ q: "galaxy", type: "video", pixabayOptIn: true });
    const pb = sources.find((x) => x.name === "Pixabay");
    expect(pb?.ok).toBe(false);
    expect(pb?.note).toBe("pixabay_not_configured");
  });
});
