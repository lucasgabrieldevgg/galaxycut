// Muxer Mediabunny: coleta em stream e erro honesto sem quadros.
import { describe, expect, it } from "vitest";
import { ChunkCollector, GalaxyMuxer } from "./muxer";

describe("ChunkCollector", () => {
  it("remonta partes fora de ordem pela posição", async () => {
    const c = new ChunkCollector();
    c.onData(new Uint8Array([3, 4]), 2);
    c.onData(new Uint8Array([1, 2]), 0);
    const buf = new Uint8Array(await c.toBlob("video/mp4").arrayBuffer());
    expect([...buf]).toEqual([1, 2, 3, 4]);
    expect(c.bytes).toBe(4);
  });
});

describe("GalaxyMuxer", () => {
  it("escreve o contêiner WebM em stream (magic EBML 1A 45 DF A3)", async () => {
    const collector = new ChunkCollector();
    const muxer = new GalaxyMuxer({
      format: "webm",
      videoCodec: "vp8",
      frameRate: 30,
      audioCodec: null,
      onData: collector.onData,
    });
    await muxer.start();
    await muxer.finalize();
    const buf = new Uint8Array(await collector.toBlob("video/webm").arrayBuffer());
    expect(buf.length).toBeGreaterThan(10);
    expect([...buf.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
  });
});
