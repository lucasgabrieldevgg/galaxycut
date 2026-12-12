// GalaxyCut — a logo VERDADEIRA do app (a mesma do repo: public/logo.svg).
// Quadrado arredondado com a órbita da galáxia, planeta, estrelas e o play
// com contorno — usada no TopBar, na home e no onboarding. Nada de "raizinho".
// Cores sólidas (sem gradiente): espaço profundo, órbita celeste, planeta
// âmbar, play verde — o acento do app.
"use client";

export function BrandLogo({ size = 32, glow = true }: { size?: number; glow?: boolean }) {
  return (
    <span
      className="gc-brand relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[22.7%] border border-white/10"
      style={{
        width: size,
        height: size,
        boxShadow: glow ? "0 0 14px var(--gc-accent-glow)" : undefined,
      }}
      aria-hidden
    >
      <svg viewBox="0 0 512 512" width={size} height={size}>
        <rect width="512" height="512" rx="116" fill="#0e1430" />

        {/* estrelas */}
        <g fill="#e2e8f0" className="gc-logo-stars">
          <circle cx="92" cy="96" r="5" opacity="0.85" />
          <circle cx="150" cy="58" r="3" opacity="0.5" />
          <circle cx="428" cy="120" r="4" opacity="0.7" />
          <circle cx="466" cy="200" r="2.6" opacity="0.5" />
          <circle cx="70" cy="300" r="3" opacity="0.55" />
          <circle cx="120" cy="420" r="4" opacity="0.65" />
          <circle cx="452" cy="352" r="3.4" opacity="0.6" />
          <circle cx="392" cy="448" r="2.6" opacity="0.45" />
          <circle cx="256" cy="46" r="2.4" opacity="0.4" />
          <path d="M402 60l3.2 8.4 8.4 3.2-8.4 3.2-3.2 8.4-3.2-8.4-8.4-3.2 8.4-3.2z" fill="#fef9c3" opacity="0.9" />
          <path d="M86 176l2.2 5.8 5.8 2.2-5.8 2.2-2.2 5.8-2.2-5.8-5.8-2.2 5.8-2.2z" fill="#a5f3fc" opacity="0.7" />
        </g>

        {/* órbita da galáxia */}
        <g transform="rotate(-24 256 250)">
          <ellipse
            cx="256" cy="250" rx="196" ry="72"
            fill="none" stroke="#7dd3fc" strokeWidth="14" strokeLinecap="round"
          />
        </g>

        {/* planeta na órbita */}
        <circle cx="392" cy="180" r="17" fill="#f5b73d" />
        <circle cx="392" cy="180" r="17" fill="none" stroke="#fde68a" strokeWidth="3" opacity="0.7" />

        {/* play */}
        <path d="M212 168 L344 250 L212 332 Z" fill="#22c55e" stroke="#bbf7d0" strokeWidth="7" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
