// GalaxyCut — muxer atual (Fase 3): Mediabunny (MPL-2.0), sucessor oficial
// de mp4-muxer/webm-muxer (deprecated no npm, mesmo autor).
// Adaptador fino com a mesma cara de uso de antes: chunks do WebCodecs
// entram, bytes saem em stream (ChunkCollector monta o Blob por partes,
// sem ArrayBuffer gigante). A fila serializa os add() assíncronos do
// Mediabunny respeitando a ordem de decodificação.
import {
  EncodedAudioPacketSource,
  EncodedPacket,
  EncodedVideoPacketSource,
  Mp4OutputFormat,
  Output,
  StreamTarget,
  WebMOutputFormat,
  type AudioCodec,
  type VideoCodec,
} from "mediabunny";

/**
 * P-02: coleta os chunks do muxer (StreamTarget) e monta o Blob final por
 * partes — sem um ArrayBuffer gigante + cópia no fim. Partes de Blob podem
 * ir pro disco pelo navegador; a RAM segura só os chunks em trânsito.
 * Posições fora de ordem (fastStart) são remontadas pela posição.
 */
export class ChunkCollector {
  private parts: { data: Uint8Array; position: number }[] = [];
  bytes = 0;
  onData = (data: Uint8Array, position: number) => {
    // copia: o muxer pode reusar o buffer
    this.parts.push({ data: data.slice(), position });
    this.bytes = Math.max(this.bytes, position + data.byteLength);
  };
  toBlob(mime: string): Blob {
    const sorted = [...this.parts].sort((a, b) => a.position - b.position);
    const blobParts: BlobPart[] = [];
    let cursor = 0;
    for (const part of sorted) {
      if (part.position > cursor) blobParts.push(new Uint8Array(part.position - cursor));
      const skip = Math.max(0, cursor - part.position);
      if (skip < part.data.byteLength) blobParts.push(part.data.subarray(skip) as BlobPart);
      cursor = Math.max(cursor, part.position + part.data.byteLength);
    }
    this.parts = [];
    return new Blob(blobParts, { type: mime });
  }
}

export type MuxerVideoCodec = "avc" | "vp9" | "vp8";
export type MuxerAudioCodec = "aac" | "opus" | "vorbis";

export interface MuxerOptions {
  format: "mp4" | "webm";
  videoCodec: MuxerVideoCodec;
  frameRate?: number;
  audioCodec?: MuxerAudioCodec | null;
  onData: (data: Uint8Array, position: number) => void;
}

export class GalaxyMuxer {
  private output: Output;
  private videoSource: EncodedVideoPacketSource;
  private audioSource: EncodedAudioPacketSource | null;
  private queue: Promise<void> = Promise.resolve();
  private started: Promise<void> | null = null;
  private error: unknown = null;

  constructor(opts: MuxerOptions) {
    const target = new StreamTarget(
      new WritableStream({
        write: (chunk) => {
          opts.onData(chunk.data, chunk.position);
        },
      }),
      { chunked: true, chunkSize: 8 * 1024 * 1024 }
    );
    this.output = new Output({
      format:
        opts.format === "mp4"
          ? new Mp4OutputFormat({ fastStart: "in-memory" })
          : new WebMOutputFormat(),
      target,
    });
    this.videoSource = new EncodedVideoPacketSource(opts.videoCodec as VideoCodec);
    this.output.addVideoTrack(this.videoSource, {
      frameRate: opts.frameRate,
    });
    this.audioSource = opts.audioCodec
      ? new EncodedAudioPacketSource(opts.audioCodec as AudioCodec)
      : null;
    if (this.audioSource) this.output.addAudioTrack(this.audioSource);
  }

  /** Começa a escrita (chamar antes de codificar; idempotente). */
  start(): Promise<void> {
    if (!this.started) {
      this.started = this.output.start().catch((e) => {
        this.error = e;
        throw e;
      });
    }
    return this.started;
  }

  private enqueue(fn: () => Promise<void>) {
    this.queue = this.queue
      .then(async () => {
        await this.start();
        await fn();
      })
      .catch((e) => {
        this.error = this.error ?? e;
      });
  }

  addVideoChunk(chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) {
    const packet = EncodedPacket.fromEncodedChunk(chunk);
    this.enqueue(() => this.videoSource.add(packet, meta));
  }

  addAudioChunk(chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) {
    if (!this.audioSource) return;
    const packet = EncodedPacket.fromEncodedChunk(chunk);
    const source = this.audioSource;
    this.enqueue(() => source.add(packet, meta));
  }

  /** Espera a fila, finaliza o contêiner. Erro de muxer vira exceção. */
  async finalize(): Promise<void> {
    await this.start();
    await this.queue;
    if (this.error) throw this.error instanceof Error ? this.error : new Error(String(this.error));
    await this.output.finalize();
  }

  async cancel(): Promise<void> {
    try {
      await this.output.cancel();
    } catch {
      /* já finalizado/cancelado */
    }
  }
}
