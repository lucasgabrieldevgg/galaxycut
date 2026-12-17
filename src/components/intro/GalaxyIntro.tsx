"use client";
/**
 * GalaxyIntro v3 — abertura do GalaxyCut manual (pedido do Lucas, 17/12/2026).
 * Coreografia (~3,6 s, relógio-mestre único, repete em TODA entrada):
 *   0.00–0.65  editor de vidro RETO, clipes entram, mouse clica no play (som)
 *   0.65–1.55  timeline INCLINA na HORIZONTAL (rotateY 42°): esquerda
 *              perto, lado DIREITO recua pro fundo
 *   1.30–2.35  clipe herói + playhead viajam esquerda→direita até o fundo
 *   2.35       EXPLODE lá no fundo, à direita (anel + 150 partículas)
 *   2.35–3.25  explosão VEM até a tela (partículas z→câmera + clarão + whoosh)
 *   3.00–3.60  app revelado através do clarão, direto na tela do app
 *              (sem menu de idioma depois — o app já tem a tela de idioma).
 * Skip/Esc/Enter/Espaço saem na hora. Reduced-motion: estático curto, sem som.
 * Clique do play: som REAL de mouse ("left mouse click" por Gee-Jay,
 * CC0 — freesound.org/people/Gee-Jay/sounds/172503), embutido em MP3.
 * Som só aqui. Sem gesto o navegador pode bloquear (mudo aceitável).
 */
import { useEffect, useRef, useState } from "react";
import styles from "./GalaxyIntro.module.css";
import { useT } from "@/lib/editor/i18n";

const TOTAL = 3600, CLICK = 650, TILT0 = 650, TILT1 = 1550, RUN0 = 1300, BOOM = 2350, REVEAL = 3000;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
const easeIn = (p: number) => p * p * p;
const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const expoOut = (p: number) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p));

function audioCtx() {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return AC ? new AC() : null;
}
const CLICK_MP3 = "data:audio/mpeg;base64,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";
function clickSound() {
  try {
    const a = new Audio(CLICK_MP3);
    a.volume = 0.9;
    void a.play().catch(() => { /* autoplay bloqueado: mudo aceitável */ });
  } catch { /* mudo é aceitável */ }
}
function boomSound() {
  try {
    const ctx = audioCtx(); if (!ctx) return;
    if (ctx.state !== "running") { void ctx.close().catch(() => {}); return; }
    const t = ctx.currentTime, len = Math.floor(ctx.sampleRate * 0.9);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 1.1;
    f.frequency.setValueAtTime(240, t);
    f.frequency.exponentialRampToValueAtTime(3400, t + 0.75);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(t);
    setTimeout(() => void ctx.close().catch(() => {}), 1200);
  } catch { /* mudo é aceitável */ }
}

export function GalaxyIntro({ onDone }: { ready?: boolean; onDone: () => void }) {
  const t = useT();
  const [gone, setGone] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const onDoneRef = useRef(onDone); onDoneRef.current = onDone;
  const doneRef = useRef(false);

  useEffect(() => {
    const root = rootRef.current; if (!root) return;
    const q = <T extends Element>(s: string) => root.querySelector<T>(s);
    const editor = q<HTMLDivElement>("[data-editor]")!, cursor = q<SVGSVGElement>("[data-cursor]")!;
    const playBtn = q<HTMLButtonElement>("[data-play]")!, hero = q<HTMLDivElement>("[data-hero]")!;
    const trail = q<HTMLDivElement>("[data-trail]")!, playhead = q<HTMLDivElement>("[data-playhead]")!;
    const vanish = q<HTMLDivElement>("[data-vanish]")!, flash = q<HTMLDivElement>("[data-flash]")!;
    const bar = q<HTMLDivElement>("[data-bar]")!, statusEl = q<HTMLElement>("[data-status]")!;
    const tc = q<HTMLElement>("[data-tc]")!, fx = q<HTMLCanvasElement>("[data-fx]")!;
    const stars = q<HTMLCanvasElement>("[data-stars]")!;
    const clips = Array.from(root.querySelectorAll<HTMLElement>("[data-clip]"));
    let clicked = false, boomed = false, raf = 0;

    const drawStars = () => {
      const x = stars.getContext("2d"); if (!x) return;
      let s = 42; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      stars.width = innerWidth; stars.height = innerHeight;
      x.clearRect(0, 0, stars.width, stars.height);
      for (let i = 0; i < 130; i++) {
        x.globalAlpha = 0.15 + rnd() * 0.6;
        x.fillStyle = rnd() > 0.8 ? "#86efac" : "#cbd5e1";
        x.beginPath(); x.arc(rnd() * stars.width, rnd() * stars.height, rnd() * 1.4 + 0.3, 0, 7); x.fill();
      }
    };
    drawStars(); addEventListener("resize", drawStars);

    const P: { vx: number; vy: number; vz: number; size: number; col: string; spin: number }[] = [];
    { let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      const cols = ["#ffffff", "#86efac", "#22c55e", "#93c5fd", "#fbbf24"];
      for (let i = 0; i < 150; i++) {
        const a = rnd() * Math.PI * 2, r = Math.pow(rnd(), 0.6);
        P.push({ vx: Math.cos(a) * r, vy: Math.sin(a) * r * 0.72, vz: 0.55 + rnd() * 0.9,
          size: 0.6 + rnd() * 2.2, col: cols[i % cols.length], spin: rnd() * 6.28 });
      } }
    const drawFx = (time: number) => {
      fx.width = innerWidth; fx.height = innerHeight;
      if (time < BOOM) return;
      const c = fx.getContext("2d"); if (!c) return;
      const p = seg(time, BOOM, TOTAL - 150), cx = innerWidth * 0.68, cy = innerHeight * 0.60;
      c.clearRect(0, 0, fx.width, fx.height);
      const ring = easeOut(seg(time, BOOM, BOOM + 750));
      c.globalAlpha = (1 - ring) * 0.85; c.strokeStyle = "#bbf7d0"; c.lineWidth = 2 + ring * 26;
      c.beginPath(); c.arc(cx, cy, 10 + ring * Math.max(innerWidth, innerHeight) * 0.85, 0, 7); c.stroke();
      for (const pt of P) {
        const z = 1 - p * pt.vz * 1.15; if (z <= 0.04) continue;
        const sc = 1 / Math.max(z, 0.05), spread = 46 * sc;
        const x = cx + pt.vx * spread * 3.2, y = cy + pt.vy * spread * 3.2 + p * p * 60;
        if (x < -60 || x > innerWidth + 60 || y < -60 || y > innerHeight + 60) continue;
        const sz = pt.size * sc * 1.5, alpha = clamp(p * 6) * clamp(z * 2.2);
        c.globalAlpha = alpha; c.fillStyle = pt.col;
        c.save(); c.translate(x, y); c.rotate(pt.spin + p * 4);
        c.fillRect(-sz / 2, -sz / 2, sz, sz * 0.62); c.restore();
        c.globalAlpha = alpha * 0.4; c.strokeStyle = pt.col; c.lineWidth = Math.max(1, sz * 0.3);
        c.beginPath(); c.moveTo(x, y); c.lineTo(cx + (x - cx) * 0.86, cy + (y - cy) * 0.86); c.stroke();
      }
      c.globalAlpha = 1;
    };

    const render = (time: number) => {
      bar.style.width = Math.min(100, (time / TOTAL) * 100) + "%";
      tc.textContent = "00:0" + Math.floor(time / 1000) + ":" +
        String(Math.floor((time % 1000) / 33)).padStart(2, "0");
      const rise = easeOut(seg(time, 0, 520));
      const tilt = easeInOut(seg(time, TILT0, TILT1));
      const push = lerp(1, 1.07, easeIn(seg(time, RUN0, BOOM)));
      const shake = time > BOOM && time < BOOM + 260
        ? Math.sin((time - BOOM) * 0.11) * 3 * (1 - (time - BOOM) / 260) : 0;
      const dissolve = seg(time, BOOM + 120, BOOM + 620);
      editor.style.opacity = String(rise * (1 - dissolve));
      editor.style.filter = dissolve ? `blur(${dissolve * 16}px) brightness(${1 + dissolve * 1.6})` : "none";
      editor.style.transform =
        `translate(-50%,${lerp(-46, -50, rise)}%) translateX(${shake + tilt * 170}px)` +
        ` rotateY(${lerp(0, 42, tilt)}deg) scale(${lerp(0.97, 1, rise) * push})`;
      clips.forEach((c, i) => {
        const p = easeOut(seg(time, 120 + i * 70, 520 + i * 70));
        c.style.opacity = String(p);
        c.style.transform = `translateY(${(1 - p) * 10}px) scaleX(${lerp(0.9, 1, p)})`;
      });
      const r = playBtn.getBoundingClientRect();
      if (time < CLICK + 260) {
        const p = easeInOut(seg(time, 90, CLICK));
        const x = lerp(innerWidth * 0.14, r.left + r.width * 0.6, p);
        const y = lerp(innerHeight * 0.88, r.top + r.height * 0.55, p) - Math.sin(p * Math.PI) * 64;
        cursor.style.transform = `translate(${x}px,${y}px)`;
        cursor.style.opacity = String(seg(time, 60, 220) * (1 - seg(time, CLICK + 60, CLICK + 260)));
        if (p > 0.94) playBtn.classList.add(styles.hot);
      } else cursor.style.opacity = "0";
      if (time >= CLICK && !clicked) {
        clicked = true; playBtn.textContent = "❚❚"; statusEl.textContent = "Let's edit!";
        const rip = document.createElement("i"); rip.className = styles.ripple; playBtn.appendChild(rip);
        clickSound();
      }
      const run = Math.pow(seg(time, RUN0, BOOM), 2.1);
      const hx = lerp(1.5, 76, run);
      hero.style.left = hx + "%"; playhead.style.left = hx + 8 + "%";
      hero.style.transformOrigin = "left center";
      hero.style.transform = `scaleX(${1 - run * 0.55}) scaleY(${1 - run * 0.12})`;
      playhead.style.transform = "none";
      hero.style.opacity = String(seg(time, RUN0 - 260, RUN0 + 120) * (time >= BOOM ? 0 : 1));
      hero.style.boxShadow = `0 0 ${22 + run * 46}px rgba(34,197,94,.95)`;
      trail.style.left = Math.max(0, hx - 26 * run) + "%";
      trail.style.width = 26 * run + "%";
      trail.style.opacity = String(run * (time >= BOOM ? 0 : 1));
      playhead.style.opacity = String(time >= BOOM ? 0 : 1);
      const near = seg(time, BOOM - 520, BOOM);
      vanish.style.opacity = String(time >= BOOM ? 0 : near);
      vanish.style.transform = `translate(-50%,-50%) scale(${0.4 + near * 1.5})`;
      if (time >= BOOM && !boomed) { boomed = true; boomSound(); }
      drawFx(time);
      const fl = seg(time, BOOM, BOOM + 680), flOut = seg(time, REVEAL + 160, TOTAL);
      flash.style.opacity = String(expoOut(fl) * 0.88 * (1 - flOut));
      flash.style.transform = `scale(${lerp(0.35, 2.6, easeOut(fl))})`;
      root.style.opacity = String(1 - seg(time, REVEAL + 180, TOTAL));
    };

    const finish = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      cancelAnimationFrame(raf);
      setGone(true);
      setTimeout(() => onDoneRef.current(), 440);
    };
    const onKey = (e: KeyboardEvent) => { if (["Escape", "Enter", " "].includes(e.key)) finish(); };
    addEventListener("keydown", onKey);
    q<HTMLButtonElement>("[data-skip]")?.addEventListener("click", finish);

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let reducedTimer = 0;
    if (reduced) {
      cursor.style.display = "none";
      render(REVEAL);
      reducedTimer = window.setTimeout(finish, 450);
    } else {
      const t0 = performance.now();
      const frame = (now: number) => {
        const time = now - t0;
        render(Math.min(time, TOTAL));
        if (time >= TOTAL) { finish(); return; }
        if (!doneRef.current) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }
    return () => {
      cancelAnimationFrame(raf); clearTimeout(reducedTimer);
      removeEventListener("keydown", onKey); removeEventListener("resize", drawStars);
    };
  }, []);

  return (
    <section ref={rootRef} role="dialog" aria-label="GalaxyCut opening"
      className={`${styles.intro} ${gone ? styles.gone : ""}`}>
      <canvas data-stars className={styles.stars} aria-hidden />
      <div className={styles.stage}>
        <div data-editor className={styles.editor}>
          <div className={styles.bar}>
            <i className={styles.dot} style={{ background: "#f87171" }} />
            <i className={styles.dot} style={{ background: "#fbbf24" }} />
            <i className={styles.dot} style={{ background: "#22c55e" }} />
            <b>GalaxyCut</b><span>timeline</span>
            <span data-tc className={styles.rec}>00:00:00</span>
          </div>
          <div className={styles.preview}>
            <button data-play type="button" aria-label="Play" className={styles.playBtn}>▶</button>
          </div>
          <div className={styles.ruler} aria-hidden />
          <div className={styles.tracks}>
            <div data-playhead className={styles.playhead} aria-hidden />
            <div className={styles.track}><label>V2</label><div className={styles.lane}>
              <div data-clip className={`${styles.clip} ${styles.v2}`} style={{ width: "26%" }} />
              <div data-clip className={`${styles.clip} ${styles.v2}`} style={{ width: "38%" }} />
              <div data-clip className={`${styles.clip} ${styles.v2}`} style={{ width: "20%" }} />
            </div></div>
            <div className={styles.track}><label>V1</label><div className={styles.lane}>
              <div data-trail className={styles.trail} />
              <div data-hero className={styles.hero} />
              <div data-clip className={`${styles.clip} ${styles.v1}`} style={{ width: "44%" }} />
              <div data-clip className={`${styles.clip} ${styles.v1}`} style={{ width: "30%" }} />
              <div data-clip className={`${styles.clip} ${styles.v1}`} style={{ width: "16%" }} />
            </div></div>
            <div className={styles.track}><label>A1</label><div className={styles.lane}>
              <div data-clip className={`${styles.clip} ${styles.a1}`} style={{ width: "92%" }} />
            </div></div>
          </div>
          <div className={styles.foot}>
            <small data-status>{t("intro.loading")}</small>
            <span className={styles.brand}>GALAXYCUT</span>
          </div>
        </div>
      </div>
      <div data-vanish className={styles.vanish} aria-hidden />
      <canvas data-fx className={styles.fx} aria-hidden />
      <div data-flash className={styles.flash} aria-hidden />
      <svg data-cursor className={styles.cursor} viewBox="0 0 24 24" aria-hidden>
        <path d="M5 3l14 7-6.5 1.8L9 18z" fill="#fff" stroke="#111" strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
      <button data-skip type="button" className={styles.skip}>{t("intro.skip")}</button>
      <div data-bar className={styles.progress} aria-hidden />
    </section>
  );
}
