// GalaxyCut — motor de áudio WebAudio (preview + exportação)
// "Melhorar áudio" = cadeia real de estúdio: highpass 85Hz (corta ruído grave)
// → compressor (-24dB, suave) → limitador (não deixa estourar) → +20% de ganho.
"use client";

import { obsParamsFor, type AudioFilterConfig } from "./types";
import { buildVoiceChain, ensureVoicePitch, type VoiceLane, type VoiceFxId, type VoiceFxParams } from "./voiceFx";
import { createGateNode, ensureGateModule, gateModuleReady } from "./gateWorklet";

interface Chain {
  source: MediaElementAudioSourceNode;
  gateIn: GainNode;
  gateOut: GainNode;
  gateNode: AudioWorkletNode | null;
  hp: BiquadFilterNode;
  comp: DynamicsCompressorNode;
  limiter: DynamicsCompressorNode;
  makeup: GainNode;
  gain: GainNode;
  voice: VoiceLane;
  lastGain?: number;
  lastEnhance?: boolean;
  lastFiltersSig?: string;
  lastVoiceFx?: VoiceFxId | null;
  lastFxSig?: string;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private recDest: MediaStreamAudioDestinationNode | null = null;
  private chains = new Map<string, Chain>();
  private linked = new WeakMap<HTMLMediaElement, Chain>();
  private allChains = new Set<Chain>();

  ensureContext(): AudioContext {
    if (!this.ctx) {
      const AC: typeof AudioContext =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 1;
      this.master.connect(this.ctx.destination);
      // v9.4.1: pré-carrega o worklet de pitch e RELIGA as vias de pitch das
      // cadeias que já existirem quando o módulo assentar (antes ninguém
      // religava — os efeitos de tonalidade ficavam em bypass pra sempre)
      void ensureVoicePitch(this.ctx).then((ok) => {
        if (ok) for (const c of this.allChains) c.voice.enablePitch();
      });
      // v9.4.3: o portão de ruído é um worklet também — carrega junto e
      // religa as cadeias existentes quando o módulo ficar pronto
      void ensureGateModule(this.ctx).then((ok) => {
        if (ok) for (const c of this.allChains) this.enableGateOn(c);
      });
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  /** v9.4.1: este elemento já foi capturado pelo WebAudio? (criar
   *  MediaElementSource é IRREVERSÍVEL — depois disso o áudio do elemento
   *  SEMPRE passa pela cadeia; o volume nativo dele vira só um pré-ganho) */
  isLinked(el: HTMLMediaElement): boolean {
    return this.linked.has(el);
  }

  /** Cria (ou recupera) o grafo de um elemento. Seguro chamar repetidamente. */
  attach(key: string, el: HTMLMediaElement): Chain | null {
    const existing = this.linked.get(el);
    if (existing) {
      this.chains.set(key, existing);
      return existing;
    }
    try {
      const ctx = this.ensureContext();
      const source = ctx.createMediaElementSource(el);
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 20; // ~bypass
      const comp = ctx.createDynamicsCompressor();
      // ~bypass por padrão
      comp.threshold.value = 0;
      comp.knee.value = 0;
      comp.ratio.value = 1;
      comp.attack.value = 0.006;
      comp.release.value = 0.25;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.5;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.1;
      const makeup = ctx.createGain();
      makeup.gain.value = 1;
      const gain = ctx.createGain();
      gain.gain.value = 1;
      // efeitos de voz: via bypassável ANTES da cadeia OBS (o mesmo grafo
      // roda na exportação — buildVoiceChain é a fonte única)
      const voice = buildVoiceChain(ctx);
      // v9.4.3: portão de ruído ANTES do passa-alta (tira o chiado de fundo
      // antes de qualquer processamento). Sem o worklet pronto, fica em
      // bypass honesto — o resto da cadeia continua funcionando.
      const gateIn = ctx.createGain();
      const gateOut = ctx.createGain();
      const gateNode = createGateNode(ctx);
      if (gateNode) {
        gateIn.connect(gateNode);
        gateNode.connect(gateOut);
      } else {
        gateIn.connect(gateOut);
      }
      source.connect(voice.input);
      voice.output.connect(gateIn);
      gateOut.connect(hp).connect(comp).connect(limiter).connect(makeup).connect(gain).connect(this.master!);
      const chain: Chain = { source, gateIn, gateOut, gateNode, hp, comp, limiter, makeup, gain, voice, lastGain: 1, lastEnhance: false };
      this.linked.set(el, chain);
      this.allChains.add(chain);
      this.chains.set(key, chain);
      // worklet de pitch pode ter ficado pronto depois do build — religa agora
      chain.voice.enablePitch();
      // idem pro portão de ruído
      this.enableGateOn(chain);
      // v9.4.1: elemento capturado nasce LIMPO (volume nativo 1 / sem mudo —
      // o ganho real da prévia é sempre o nó de ganho da cadeia)
      el.muted = false;
      el.volume = 1;
      return chain;
    } catch {
      // elemento já conectado a outro contexto ou contexto indisponível
      return this.chains.get(key) ?? null;
    }
  }

  getChain(key: string): Chain | null {
    return this.chains.get(key) ?? null;
  }

  /** v9.4.3: insere o worklet do portão quando ele carrega DEPOIS da cadeia
   *  (mesmo padrão do enablePitch do voiceFx) — reconexão de 3 nós, sem
   *  risco de estalo porque o portão começa desligado. */
  private enableGateOn(chain: Chain) {
    if (!this.ctx || chain.gateNode || !gateModuleReady(this.ctx)) return;
    const node = createGateNode(this.ctx);
    if (!node) return;
    try {
      chain.gateIn.disconnect();
    } catch {
      /* noop */
    }
    chain.gateIn.connect(node);
    node.connect(chain.gateOut);
    chain.gateNode = node;
  }

  dropClip(key: string) {
    // Apenas desassocia a chave da cadeia sem desconectar o nó físico do elemento
    this.chains.delete(key);
  }

  /** Atualiza ganho/filtros estilo OBS por frame sem sobrecarregar a fila DSP do WebAudio */
  update(key: string, opts: { gain: number; enhance: boolean; filters?: AudioFilterConfig; voiceFx?: VoiceFxId | null; voiceFxParams?: VoiceFxParams | null }) {
    const c = this.chains.get(key);
    if (!c || !this.ctx) return;
    const t = this.ctx.currentTime;
    
    // Multiplicador de ganho de volume (dB para escala linear)
    let effGain = Math.max(0, opts.gain);
    if (opts.filters?.gainDb) {
      effGain *= Math.pow(10, opts.filters.gainDb / 20);
    }
    
    if (c.lastGain === undefined || Math.abs(c.lastGain - effGain) > 0.0005) {
      c.lastGain = effGain;
      try {
        c.gain.gain.cancelScheduledValues(t);
        c.gain.gain.setValueAtTime(effGain, t);
      } catch {
        c.gain.gain.value = effGain;
      }
    }

    // efeito de voz (robô/rádio/megafone/eco/…): troca com crossfade — fora do
    // signature dos filtros OBS pra não reconfigurar a cadeia à toa
    const fxSig = `${opts.voiceFx ?? "null"}|${opts.voiceFxParams?.intensity ?? 1}|${opts.voiceFxParams?.pitch ?? 0}`;
    if (opts.voiceFx !== undefined && c.lastVoiceFx !== opts.voiceFx) {
      c.lastVoiceFx = opts.voiceFx;
      try {
        c.voice.setFx(opts.voiceFx, t, opts.voiceFxParams ?? undefined);
      } catch {
        /* noop */
      }
    } else if (opts.voiceFx !== undefined && c.lastVoiceFx === opts.voiceFx && c.lastFxSig !== fxSig) {
      // mesmo efeito, parâmetros novos (intensidade/tonalidade mexeram)
      try {
        c.voice.setFx(opts.voiceFx, t, opts.voiceFxParams ?? undefined);
      } catch {
        /* noop */
      }
    }
    c.lastFxSig = fxSig;

    const filtersSig = JSON.stringify(opts.filters ?? null) + ":" + opts.enhance;
    if (c.lastFiltersSig === filtersSig) return;
    c.lastFiltersSig = filtersSig;

    // M-10: mesmos parâmetros da exportação (obsParamsFor)
    const p = obsParamsFor(opts.filters, opts.enhance);
    try {
      c.hp.frequency.cancelScheduledValues(t);
      c.hp.frequency.setValueAtTime(p.hpFreq, t);
      c.comp.threshold.cancelScheduledValues(t);
      c.comp.threshold.setValueAtTime(p.compThreshold, t);
      c.comp.knee.cancelScheduledValues(t);
      c.comp.knee.setValueAtTime(p.compKnee, t);
      c.comp.ratio.cancelScheduledValues(t);
      c.comp.ratio.setValueAtTime(p.compRatio, t);
      c.comp.attack.cancelScheduledValues(t);
      c.comp.attack.setValueAtTime(p.compAttack, t);
      c.comp.release.cancelScheduledValues(t);
      c.comp.release.setValueAtTime(p.compRelease, t);
      c.makeup.gain.cancelScheduledValues(t);
      c.makeup.gain.setValueAtTime(p.makeup, t);
      c.limiter.threshold.cancelScheduledValues(t);
      c.limiter.threshold.setValueAtTime(p.limiterThreshold, t);
      c.limiter.ratio.cancelScheduledValues(t);
      c.limiter.ratio.setValueAtTime(p.limiterRatio, t);
      c.limiter.release.cancelScheduledValues(t);
      c.limiter.release.setValueAtTime(p.limiterRelease, t);
      // portão de ruído (worklet) — sem nó, bypass honesto
      if (c.gateNode) {
        try {
          c.gateNode.parameters.get("enabled")!.value = p.gateOn ? 1 : 0;
          c.gateNode.parameters.get("threshold")!.value = p.gateThreshold;
        } catch {
          /* noop */
        }
      }
    } catch {
      /* noop */
    }
  }

  /** Fluxo de áudio para gravar na exportação. */
  getRecordingStream(): MediaStream {
    const ctx = this.ensureContext();
    if (!this.recDest) {
      this.recDest = ctx.createMediaStreamDestination();
      this.master!.connect(this.recDest);
    }
    return this.recDest.stream;
  }

  pauseAll() {
    if (!this.ctx || !this.master) return;
    try {
      this.master.gain.setValueAtTime(1, this.ctx.currentTime);
    } catch {
      /* noop */
    }
  }
}

export const audioEngine = new AudioEngine();

// hook de depuração/testes (mesmo espírito do __gcEngine do playback) — só dev
if (typeof window !== "undefined" && process.env.NODE_ENV === "development") {
  (window as unknown as { __gcAudio?: AudioEngine }).__gcAudio = audioEngine;
}

