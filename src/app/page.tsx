"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { GalaxyIntro } from "@/components/intro/GalaxyIntro";
import { LanguageMenu } from "@/components/intro/LanguageMenu";

const GalaxyCutApp = dynamic(() => import("@/components/editor/GalaxyCutApp").then((m) => m.GalaxyCutApp), {
  ssr: false,
  loading: () => (
    <div className="flex h-screen w-full items-center justify-center bg-[#080b11]">
      <div className="gc-rise flex flex-col items-center gap-3">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-[var(--gc-accent)] border-t-transparent" />
        <p className="text-sm text-zinc-500">Loading GalaxyCut…</p>
      </div>
    </div>
  ),
});

export default function Page() {
  // Intro glass: só landing, 1x/sessão, nunca em link compartilhado (#s=).
  // O app carrega por baixo; a intro nunca segura a entrada (Skip/Esc saem).
  const [introDone, setIntroDone] = useState(true);
  useEffect(() => {
    try {
      const shared = window.location.hash.includes("s=");
      const seen = sessionStorage.getItem("galaxycut_intro_seen");
      if (!shared && !seen) setIntroDone(false);
    } catch { /* sem storage: sem intro, app direto */ }
  }, []);
  const finishIntro = () => {
    try { sessionStorage.setItem("galaxycut_intro_seen", "1"); } catch { /* noop */ }
    setIntroDone(true);
  };
  return (
    <>
      <GalaxyCutApp />
      {!introDone && <GalaxyIntro ready onDone={finishIntro} />}
      <LanguageMenu introDone={introDone} />
    </>
  );
}
