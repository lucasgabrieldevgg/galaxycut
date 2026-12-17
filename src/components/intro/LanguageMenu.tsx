"use client";
/**
 * LanguageMenu — menuzinho de língua da primeira abertura + botão globo.
 * Inglês é o idioma original/padrão do GalaxyCut; PT/ES são escolha.
 * - 1ª abertura (sem `galaxycut_lang_v1` no localStorage): o menu sobe
 *   DEPOIS da intro terminar/pular — nunca atrapalha a abertura.
 * - Escolha salva em localStorage (mesma chave do i18n.ts atual) e vale
 *   na hora, sem recarregar. Troca depois: botão globo ou Configurações.
 * Integração: renderizar ao lado da GalaxyIntro, passar `introDone`.
 * No i18n.ts: trocar o padrão e o fallback de PT para EN
 *   (lang: "en";  DICTS[lang][key] ?? EN[key] ?? key)
 * e adicionar as chaves intro.* nos 3 dicionários (ver ORDEM-EXECUTOR.md).
 */
import { useEffect, useState } from "react";
import { LANGUAGES, useLang, useT, type LangId } from "@/lib/editor/i18n";

const LS_KEY = "galaxycut_lang_v1";

export function LanguageMenu({ introDone }: { introDone: boolean }) {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const setLang = useLang((s) => s.setLang); // já salva no localStorage + <html lang>
  const [open, setOpen] = useState(false);
  const [firstOpen] = useState(() => {
    try { return !localStorage.getItem(LS_KEY); } catch { return false; }
  });

  useEffect(() => {
    if (!introDone || !firstOpen) return;
    const id = setTimeout(() => setOpen(true), 420); // sobe depois da explosão
    return () => clearTimeout(id);
  }, [introDone, firstOpen]);

  const choose = (l: LangId) => { setLang(l); setOpen(false); };

  return (
    <>
      <button type="button" aria-label={t("intro.language")} onClick={() => setOpen((v) => !v)}
        style={{ position: "absolute", top: 20, left: 22, zIndex: 61, borderRadius: 999,
          padding: "9px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer",
          background: "rgba(255,255,255,.07)", color: "inherit",
          border: "1px solid rgba(255,255,255,.14)", backdropFilter: "blur(10px)" }}>
        🌐 {lang.toUpperCase()}
      </button>
      {open && (
        <div role="dialog" aria-label={t("intro.langTitle")}
          style={{ position: "absolute", left: "50%", bottom: "9%", transform: "translateX(-50%)",
            zIndex: 62, textAlign: "center", borderRadius: 16, padding: "16px 18px",
            background: "rgba(20,27,40,.55)", border: "1px solid rgba(255,255,255,.14)",
            backdropFilter: "blur(18px) saturate(1.4)", boxShadow: "0 24px 60px rgba(0,0,0,.5)" }}>
          <b style={{ display: "block", fontSize: 15, marginBottom: 4 }}>{t("intro.langTitle")}</b>
          <small style={{ display: "block", marginBottom: 12, fontSize: 12, opacity: 0.7 }}>
            {t("intro.langHint")}
          </small>
          <div style={{ display: "flex", gap: 8 }}>
            {LANGUAGES.map((l) => (
              <button key={l.id} type="button" aria-pressed={lang === l.id}
                onClick={() => choose(l.id)}
                style={{ borderRadius: 11, padding: "10px 16px", fontSize: 14, fontWeight: 600,
                  cursor: "pointer", border: "1px solid rgba(255,255,255,.14)",
                  background: lang === l.id ? "#22c55e" : "rgba(255,255,255,.07)",
                  color: lang === l.id ? "#04140a" : "inherit" }}>
                {l.flag} {l.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
