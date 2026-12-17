"use client";
/**
 * GalaxyIntro — abertura do GalaxyCut (substitui o spinner "Carregando…").
 * Editor de vidro (glass) + timeline em perspectiva no fundo + agulha girando
 * + mouse suave até o botão + clique com som gostoso + explosão pro app.
 *
 * Regras (pedido do Lucas, 17/12/2026):
 * - Só na landing/launcher. Nunca dentro do editor. Som só aqui, e o
 *   AudioContext é fechado ao sair (não vaza pro app).
 * - Nunca segura o app: Skip/Esc/Enter/clique saem na hora; teto de 2,6 s
 *   quando `ready`; se o app ainda carrega, segura o vidro (sem travar a
 *   thread) e explode assim que `ready` virar true.
 * - prefers-reduced-motion: tela estática curta (450 ms), sem mouse, sem som.
 * - Leve pro PC de 4 GB: só transform/opacity, ≤28 partículas, 1 backdrop-filter.
 * - Áudio sem gesto pode ser bloqueado pelo navegador: fica mudo, sem erro.
 */
import { useEffect, useRef, useState } from "react";
import styles from "./GalaxyIntro.module.css";
import { useT } from "@/lib/editor/i18n";

const TOTAL = 2600; // teto duro (ms) depois que o app está pronto
const CLICK_AT = 1550;

function clickSound() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    if (ctx.state !== "running") { setTimeout(() => void ctx.close().catch(() => {}), 400); return; }
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    g.connect(ctx.destination);
    [740, 1180].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(f, t + i * 0.045);
      o.frequency.exponentialRampToValueAtTime(f * 1.35, t + i * 0.045 + 0.09);
      o.connect(g);
      o.start(t + i * 0.045);
      o.stop(t + 0.3);
    });
    setTimeout(() => void ctx.close().catch(() => {}), 500);
  } catch { /* mudo é aceitável, travar não */ }
}

export function GalaxyIntro({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const t = useT();
  const [gone, setGone] = useState(false);
  const [boom, setBoom] = useState(false);
  const [hot, setHot] = useState(false);
  const [press, setPress] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const cursorRef = useRef<SVGSVGElement>(null);
  const enterRef = useRef<HTMLButtonElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef(false);
  const clickedRef = useRef(false);
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finish = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      setGone(true);
      setTimeout(() => onDoneRef.current(), 460);
    };
    const explode = () => {
      const root = rootRef.current, btn = enterRef.current;
      if (!root || !btn) return;
      const r = btn.getBoundingClientRect();
      const colors = ["#22c55e", "#4d6bfe", "#fbbf24", "#ffffff"];
      for (let i = 0; i < 28; i++) {
        const s = document.createElement("i");
        s.className = styles.spark;
        s.style.background = colors[i % colors.length];
        s.style.left = `${r.left + r.width / 2}px`;
        s.style.top = `${r.top + r.height / 2}px`;
        root.appendChild(s);
        const a = (i / 28) * Math.PI * 2 + Math.random() * 0.4;
        const d = 90 + Math.random() * 190;
        s.animate(
          [
            { transform: "translate(0,0) rotate(0)", opacity: 1 },
            { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d - 40}px) rotate(${Math.random() * 540 - 270}deg)`, opacity: 0 },
          ],
          { duration: 620 + Math.random() * 260, easing: "cubic-bezier(.17,.84,.44,1)" },
        ).onfinish = () => s.remove();
      }
    };
    const doClick = () => {
      if (clickedRef.current || doneRef.current) return;
      clickedRef.current = true;
      setPress(true);
      clickSound();
      setTimeout(() => { setBoom(true); explode(); }, 130);
      setTimeout(finish, 620);
    };
    const onKey = (e: KeyboardEvent) => { if (["Escape", "Enter", " "].includes(e.key)) finish(); };
    window.addEventListener("keydown", onKey);
    (rootRef.current?.querySelector("[data-skip]") as HTMLButtonElement | null)
      ?.addEventListener("click", finish);
    enterRef.current?.addEventListener("click", doClick);

    if (reduced) {
      const id = setTimeout(finish, 450);
      return () => { clearTimeout(id); window.removeEventListener("keydown", onKey); };
    }
    const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const t = now - t0;
      if (barRef.current) barRef.current.style.width = `${Math.min(100, (t / TOTAL) * 100)}%`;
      if (headRef.current) headRef.current.style.left = `${4 + Math.min(1, t / CLICK_AT) * 88}%`;
      const btn = enterRef.current, cur = cursorRef.current;
      if (btn && cur) {
        const r = btn.getBoundingClientRect();
        const p = easeInOut(Math.min(1, Math.max(0, (t - 380) / 1050)));
        const x = window.innerWidth * 0.16 + (r.left + r.width * 0.62 - window.innerWidth * 0.16) * p;
        const y = window.innerHeight * 0.86 + (r.top + r.height * 0.55 - window.innerHeight * 0.86) * p - Math.sin(p * Math.PI) * 70;
        cur.style.transform = `translate(${x}px,${y}px)`;
        if (p > 0.96) setHot(true);
      }
      // clica quando o app está pronto (ou no teto, se já pronto antes);
      // se ainda carrega, segura o vidro sem travar — Skip continua valendo.
      if (t >= CLICK_AT && readyRef.current) doClick();
      if (t >= TOTAL && readyRef.current) finish();
      if (!doneRef.current) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("keydown", onKey); };
  }, []);

  return (
    <section ref={rootRef} role="dialog" aria-label={t("intro.enter")}
      className={`${styles.intro} ${gone ? styles.gone : ""} ${boom ? styles.boom : ""}`}>
      <div className={styles.floor} aria-hidden />
      <div className={styles.dial} aria-hidden><div className={styles.needle} /></div>
      <button type="button" data-skip className={styles.skip}>{t("intro.skip")}</button>
      <div className={styles.glass}>
        <div className={styles.bar}>
          <i className={styles.dot} style={{ background: "#f87171" }} />
          <i className={styles.dot} style={{ background: "#fbbf24" }} />
          <i className={styles.dot} style={{ background: "#22c55e" }} />
          <b>GalaxyCut</b><span>timeline</span>
        </div>
        <div className={styles.preview} aria-hidden />
        <div className={styles.ruler} aria-hidden />
        <div className={styles.tracks}>
          <div ref={headRef} className={styles.playhead} aria-hidden />
          <div className={styles.track}><label>V2</label><div className={styles.lane}>
            <div className={`${styles.clip} ${styles.v2}`} style={{ width: "26%", animationDelay: ".15s" }} />
            <div className={`${styles.clip} ${styles.v2}`} style={{ width: "38%", animationDelay: ".28s" }} />
            <div className={`${styles.clip} ${styles.v2}`} style={{ width: "20%", animationDelay: ".4s" }} />
          </div></div>
          <div className={styles.track}><label>V1</label><div className={styles.lane}>
            <div className={`${styles.clip} ${styles.v1}`} style={{ width: "44%", animationDelay: ".22s" }} />
            <div className={`${styles.clip} ${styles.v1}`} style={{ width: "30%", animationDelay: ".36s" }} />
            <div className={`${styles.clip} ${styles.v1}`} style={{ width: "16%", animationDelay: ".48s" }} />
          </div></div>
          <div className={styles.track}><label>A1</label><div className={styles.lane}>
            <div className={`${styles.clip} ${styles.a1}`} style={{ width: "92%", animationDelay: ".3s" }} />
          </div></div>
        </div>
        <div className={styles.foot}>
          <small>{ready ? t("intro.ready") : t("intro.loading")}</small>
          <button ref={enterRef} type="button"
            className={`${styles.enter} ${hot ? styles.hot : ""} ${press ? styles.press : ""}`}>
            {t("intro.enter")}
          </button>
        </div>
      </div>
      <svg ref={cursorRef} className={styles.cursor} viewBox="0 0 24 24" aria-hidden>
        <path d="M5 3l14 7-6.5 1.8L9 18z" fill="#fff" stroke="#111" strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
      <div ref={barRef} className={styles.progress} aria-hidden />
    </section>
  );
}
