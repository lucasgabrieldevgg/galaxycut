"use client";
/**
 * GalaxyIntro v2 — abertura do GalaxyCut manual (pedido do Lucas, 17/12/2026).
 * Coreografia (~3,6 s, relógio-mestre único, repete em TODA entrada):
 *   0.00–0.65  editor de vidro RETO, clipes entram, mouse clica no play (som)
 *   0.65–1.55  timeline INCLINA em perspectiva 3D (fundo longe)
 *   1.30–2.35  clipe herói + playhead viajam até o fundo, acelerando
 *   2.35       EXPLODE lá no fundo (anel + 150 partículas com profundidade)
 *   2.35–3.25  explosão VEM até a tela (partículas z→câmera + clarão + whoosh)
 *   3.00–3.60  app revelado através do clarão, direto na tela do app
 *              (sem menu de idioma depois — o app já tem a tela de idioma).
 * Skip/Esc/Enter/Espaço saem na hora. Reduced-motion: estático curto, sem som.
 * Som só aqui; AudioContext fechado ao sair. Sem gesto pode ficar mudo.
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
function clickSound() {
  try {
    const ctx = audioCtx(); if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    if (ctx.state !== "running") { setTimeout(() => void ctx.close().catch(() => {}), 400); return; }
    const t = ctx.currentTime, g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    g.connect(ctx.destination);
    [740, 1180].forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = "sine";
      o.frequency.setValueAtTime(f, t + i * 0.045);
      o.frequency.exponentialRampToValueAtTime(f * 1.35, t + i * 0.045 + 0.09);
      o.connect(g); o.start(t + i * 0.045); o.stop(t + 0.3);
    });
    setTimeout(() => void ctx.close().catch(() => {}), 500);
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
      const p = seg(time, BOOM, TOTAL - 150), cx = innerWidth * 0.76, cy = innerHeight * 0.44;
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
      const push = lerp(1, 1.14, easeIn(seg(time, RUN0, BOOM)));
      const shake = time > BOOM && time < BOOM + 260
        ? Math.sin((time - BOOM) * 0.11) * 3 * (1 - (time - BOOM) / 260) : 0;
      const dissolve = seg(time, BOOM + 120, BOOM + 620);
      editor.style.opacity = String(rise * (1 - dissolve));
      editor.style.filter = dissolve ? `blur(${dissolve * 16}px) brightness(${1 + dissolve * 1.6})` : "none";
      editor.style.transform =
        `translate(-50%,${lerp(-44, -50, rise) + tilt * 7}%) translateX(${shake}px)` +
        ` rotateX(${lerp(0, 60, tilt)}deg) rotateY(${lerp(0, -13, tilt)}deg) scale(${lerp(0.97, 1, rise) * push})`;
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
      const hx = lerp(1.5, 74, run);
      hero.style.left = hx + "%"; playhead.style.left = hx + 8.5 + "%";
      hero.style.transform = `translateY(${-run * 205}px) scale(${1 - run * 0.5})`;
      playhead.style.transform = `translateY(${-run * 150}px) scaleY(${1 - run * 0.55})`;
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
