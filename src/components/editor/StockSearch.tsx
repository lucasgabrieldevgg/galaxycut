// GalaxyCut — busca online de fotos, vídeos, músicas (livres de direitos) e figurinhas.
// Layout 100% responsivo e otimizado para qualquer monitor e resolução:
// cabeçalho ultra-compacto com rolagem suave contínua para visualização ampla dos vídeos/áudios.
"use client";

import { useState, useRef, useEffect, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Info, X } from "lucide-react";
import {
  Search,
  Video,
  Music4,
  ImageIcon,
  AudioLines,
  Sticker,
  Loader2,
  Plus,
  Play,
  Sparkles,
  Clock,
  Film,
  Music2,
  Flame,
  Star,
  SlidersHorizontal,
} from "lucide-react";
import { useProject } from "@/lib/editor/store";
import { useSettings } from "@/lib/editor/settings";
import { registry } from "@/lib/editor/media";
import { licenseLevel, LICENSE_STYLE } from "@/lib/editor/types";
import { StockItem, downloadStockFile, searchStock, resolveStockPlayable, type StockSourceStatus } from "@/lib/editor/stockClient";
import { useFavorites } from "@/lib/editor/favorites";
import { useT } from "@/lib/editor/i18n";
import {
  SHORTS_CATEGORIES,
  CuratedShortsTrack,
  ShortsVibe,
} from "@/lib/editor/shortsAudio";
import { StockPreviewModal } from "./StockPreviewModal";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";

type StockType = "image" | "video" | "music" | "sfx" | "sticker";
type DurId = "any" | "short" | "mid" | "long" | "custom";

/** Emojis (sub-aba de Stickers — 100% offline) — categorias com chips. */
const STICKER_SETS: { key: string; emojis: string[] }[] = [
  { key: "reactions", emojis: ["😂", "🔥", "❤️", "😍", "💀", "😭", "🤯", "😎", "🥳", "🤔", "👀", "👏", "🥰", "😴", "🤡", "😱"] },
  { key: "gaming", emojis: ["🎮", "🕹️", "🏆", "👾", "🎯", "⚡", "💥", "👑", "🚀", "💣", "💎", "⭐", "🎲", "🎤", "🥇", "🔧"] },
  { key: "symbols", emojis: ["✨", "💯", "⚠️", "❌", "✅", "❗", "❓", "🔔", "💰", "💸", "🔞", "🎵", "🆗", "🆒", "💤", "🔊"] },
  { key: "arrows", emojis: ["➡️", "⬅️", "⬆️", "⬇️", "↗️", "↘️", "👉", "👈", "👆", "👇", "💫", "🔁", "🔄", "↩️", "↪️", "🔀"] },
  { key: "food", emojis: ["🍕", "🍔", "🌮", "🍿", "🍩", "🍪", "🎂", "☕", "🥤", "🍓", "🍉", "🍇", "🍫", "🧁", "🍣", "🥑"] },
  { key: "animals", emojis: ["🐶", "🐱", "🐭", "🐹", "🐰", "🦊", "🐻", "🐼", "🐨", "🦁", "🐸", "🐵", "🦄", "🐔", "🦖", "🐙"] },
  { key: "sports", emojis: ["⚽", "🏀", "🏈", "⚾", "🎾", "🏐", "🏓", "🥊", "🛹", "🏂", "🏊", "🚴", "🏆", "🥅", "⛳", "🎳"] },
  { key: "nature", emojis: ["🌈", "☀️", "🌙", "⭐", "☁️", "🌊", "🌸", "🌴", "🍁", "❄️", "🌵", "🌻", "🍀", "🌋", "🌱", "🌏"] },
  { key: "objects", emojis: ["📱", "💻", "🎥", "📷", "🎧", "🕹️", "💡", "🔒", "🎁", "📚", "✏️", "🕐", "🔋", "🧲", "🔎", "🗑️"] },
  { key: "party", emojis: ["🎉", "🎊", "🎈", "🎁", "🥳", "🍾", "🍰", "🎆", "🎇", "🪩", "🎺", "🥁", "🕺", "💃", "🙌", "🤝"] },
];

/** Categorias de figurinhas PNG (busca online com termo pronto) */
/** Gêneros musicais */
const GENRES = [
  { id: "all", label: "Todas" },
  { id: "shorts", label: "🔥 Instrumentais (Sem Voz)" },
  { id: "lofi", label: "Lo-Fi" },
  { id: "electronic", label: "Eletrônica" },
  { id: "ambient", label: "Ambiente" },
  { id: "hiphop", label: "Hip-Hop" },
  { id: "cinematic", label: "Cinematográfica" },
  { id: "rock", label: "Rock" },
  { id: "pop", label: "Pop" },
  { id: "jazz", label: "Jazz" },
  { id: "classical", label: "Clássica" },
  { id: "acoustic", label: "Acústica" },
];

/** Duração */
const DURATIONS: { id: DurId; label: string; min?: number; max?: number }[] = [
  { id: "any", label: "Qualquer duração" },
  { id: "short", label: "Curto (< 15s)", max: 15 },
  { id: "mid", label: "Médio (15s–1min)", min: 15, max: 60 },
  { id: "long", label: "Longo (> 1min)", min: 60 },
  { id: "custom", label: "Personalizado" },
];

/** Exemplos rápidos por tipo de busca (aparecem quando a aba abre vazia) */
const SFX_EXAMPLES = [
  { label: "Transição Whoosh", q: "whoosh transition" },
  { label: "Pop", q: "pop" },
  { label: "Impacto / Boom", q: "cinematic boom impact" },
  { label: "Clique de Mouse", q: "mouse click" },
  { label: "Notificação", q: "notification bell" },
  { label: "Risada / Meme", q: "meme laugh" },
  { label: "Moeda / Level Up", q: "coin level up" },
  { label: "Explosão", q: "explosion" },
];

const MUSIC_EXAMPLES = [
  { label: "Lo-Fi calmo", q: "lofi chill beat" },
  { label: "Épico / Trailer", q: "epic cinematic trailer" },
  { label: "Vlog leve", q: "happy ukulele vlog" },
  { label: "Suspense", q: "suspense tension ambient" },
  { label: "Corporativo", q: "corporate upbeat clean" },
  { label: "Piano emotivo", q: "emotional piano" },
];

const VIDEO_EXAMPLES = [
  { label: "Natureza / Drone", q: "nature drone landscape" },
  { label: "Cidade à noite", q: "city night neon" },
  { label: "Gameplay retros", q: "retro gaming" },
  { label: "Espaço", q: "space stars" },
  { label: "Esporte", q: "sport action" },
  { label: "Comida", q: "food closeup" },
];

const IMAGE_EXAMPLES = [
  { label: "Papel de parede", q: "wallpaper background" },
  { label: "Textura", q: "texture abstract" },
  { label: "Montanhas", q: "mountain landscape" },
  { label: "Tecnologia", q: "technology circuit" },
  { label: "Céu / Nuvens", q: "sky clouds" },
  { label: "Cyberpunk", q: "cyberpunk city" },
];

function fmtDur(d: number) {
  if (!isFinite(d)) return "—";
  const m = Math.floor(d / 60);
  const s = Math.floor(d % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function StockSearch() {
  const t = useT();
  const [noticeHidden, setNoticeHidden] = useState(false);
  const [query, setQuery] = useState("");
  const [type, setType] = useState<StockType>("video");
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<StockItem[] | null>(null);
  const [translated, setTranslated] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [dur, setDur] = useState<DurId>("any");
  const [genre, setGenre] = useState("all");
  const [shortsVibe, setShortsVibe] = useState<ShortsVibe>("all");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [cmin, setCmin] = useState(10);
  const [cmax, setCmax] = useState(60);
  // v9.4: saúde das fontes da última busca (quem caiu fica visível)
  const [sources, setSources] = useState<StockSourceStatus[] | null>(null);
  const [emojiCat, setEmojiCat] = useState<string>("all");
  const [showFilters, setShowFilters] = useState(false);
  // v9.2 — busca avançada: licença, orientação e paginação (carregar mais)
  const [license, setLicense] = useState<"any" | "free" | "credit">("any");
  const [orientation, setOrientation] = useState<"any" | "landscape" | "portrait">("any");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Modal de Prévia Grande
  // Pixabay OPT-IN: desmarcado por padrão; marcar abre o aviso de limite,
  // OK ativa (persistido) e já busca incluindo a fonte.
  const pixabayOptIn = useSettings((s) => s.pixabayOptIn);
  const [pixabayAsk, setPixabayAsk] = useState(false);
  // Limite justo excedido: diálogo com a espera (contagem regressiva) e o
  // passo a passo pra pegar a chave própria do Pixabay.
  const [pixabayLimit, setPixabayLimit] = useState<{ seconds: number; queued: boolean } | null>(null);
  useEffect(() => {
    if (!pixabayLimit || pixabayLimit.seconds <= 0) return;
    const id = setInterval(
      () => setPixabayLimit((v) => (v && v.seconds > 0 ? { ...v, seconds: v.seconds - 1 } : v)),
      1000,
    );
    return () => clearInterval(id);
  }, [pixabayLimit !== null]);

  /** Aviso do Pixabay pós-busca: sem chave no servidor → toast; limite
   *  justo excedido → diálogo com espera + como pegar a chave própria. */
  function handlePixabayNote(st: StockSourceStatus[] | undefined) {
    const pb = st?.find((x) => x.name === "Pixabay" && !x.ok);
    if (pb?.note === "pixabay_not_configured") toast.info(t("ss.pixabayUnavailable"));
    else if (pb?.note === "rate_limited") {
      setPixabayLimit({ seconds: Math.max(1, pb.retryAfter ?? 60), queued: pb.queued === true });
    }
  }
  const [previewItem, setPreviewItem] = useState<StockItem | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const addMedia = useProject((s) => s.addMedia);
  const addClipFromMedia = useProject((s) => s.addClipFromMedia);
  const isFavorite = useFavorites((s) => s.isFavorite);
  const toggleFavorite = useFavorites((s) => s.toggleFavorite);
  const favoriteItems = useFavorites((s) => s.items);

  const searchedRef = useRef(false);
  // M-11: só a busca mais recente escreve na tela (resposta velha não
  // sobrescreve a nova)
  const searchSeqRef = useRef(0);
  const [hoverVideo, setHoverVideo] = useState<string | null>(null);

  const TYPE_TABS: { id: StockType; label: string; icon: typeof ImageIcon; ph: string }[] = [
    { id: "video", label: t("ss.video"), icon: Video, ph: t("ss.phVideo") },
    { id: "music", label: t("ss.music"), icon: Music4, ph: "Ex: curiosidades, lofi, tech, mistério..." },
    { id: "sfx", label: t("ss.sfx"), icon: AudioLines, ph: t("ss.phSfx") },
    { id: "image", label: t("ss.photo"), icon: ImageIcon, ph: t("ss.phPhoto") },
    { id: "sticker", label: t("ss.emojis"), icon: Sticker, ph: t("ss.phEmoji") },
  ];

  const showDur = type !== "image" && type !== "sticker";
  const showGenre = type === "music";
  const isSticker = type === "sticker";
  const isShortsMode = type === "music" && (genre === "shorts" || genre.startsWith("shorts_"));

  async function search(e?: FormEvent) {
    e?.preventDefault();
    if (!query.trim()) return;
    const seq = ++searchSeqRef.current;
    setLoading(true);
    setTranslated(null);
    try {
      const keys = useSettings.getState().keys;
      const { results, translated: tr, sources: st } = await searchStock({
        q: query,
        type: type as "video" | "image" | "music" | "sfx",
        dur,
        genre,
        license,
        orientation: orientation as "any" | "landscape" | "portrait",
        ...(dur === "custom" ? { dmin: Math.max(0, Math.min(cmin, cmax)), dmax: Math.max(1, Math.max(cmin, cmax)) } : {}),
        pexelsKey: keys.pexels || undefined,
        pixabayKey: keys.pixabay || undefined,
        pixabayOptIn: useSettings.getState().pixabayOptIn,
        openverseKey: keys.openverse || undefined,
      });
      if (seq !== searchSeqRef.current) return;
      setItems(results);
      setSources(st ?? null);
      handlePixabayNote(st);
      setPage(1);
      setHasMore(results.length >= 20);
      if (tr && tr !== query) setTranslated(tr);
      if (!results.length && !isShortsMode) {
        toast.info(t("ss.nothing"), { description: t("ss.nothingDesc") });
      }
    } catch {
      toast.error(t("ss.fail"), { description: t("ss.failDesc") });
    } finally {
      if (seq === searchSeqRef.current) setLoading(false);
    }
  }

  async function searchDirect(qText: string, searchType = type, searchDur = dur, searchGenre = genre) {
    const qClean = qText.trim() || (searchType === "music" ? "instrumental background beat" : searchType === "sfx" ? "sound effect" : "");
    if (!qClean) return;
    const seq = ++searchSeqRef.current;
    setLoading(true);
    setTranslated(null);
    try {
      const keys = useSettings.getState().keys;
      const { results, translated: tr, sources: st } = await searchStock({
        q: qClean,
        type: searchType as "video" | "image" | "music" | "sfx",
        dur: searchDur,
        genre: searchGenre,
        license,
        orientation: orientation as "any" | "landscape" | "portrait",
        ...(searchDur === "custom" ? { dmin: Math.max(0, Math.min(cmin, cmax)), dmax: Math.max(1, Math.max(cmin, cmax)) } : {}),
        pexelsKey: keys.pexels || undefined,
        pixabayKey: keys.pixabay || undefined,
        pixabayOptIn: useSettings.getState().pixabayOptIn,
      });
      if (seq !== searchSeqRef.current) return;
      setItems(results);
      setSources(st ?? null);
      handlePixabayNote(st);
      setPage(1);
      setHasMore(results.length >= 20);
      if (tr && tr !== qClean) setTranslated(tr);
      if (!results.length && !isShortsMode) {
        toast.info(t("ss.nothing"), { description: t("ss.nothingDesc") });
      }
    } catch {
      toast.error(t("ss.fail"), { description: t("ss.failDesc") });
    } finally {
      setLoading(false);
    }
  }

  /** v9.2 — “Carregar mais”: próxima página da MESMA busca, anexando (sem
   *  perder o que já achou). Se as fontes acabaram, o botão some. */
  async function loadMore() {
    if (!query.trim() || loadingMore) return;
    const seq = ++searchSeqRef.current;
    setLoadingMore(true);
    try {
      const keys = useSettings.getState().keys;
      const nextPage = page + 1;
      const { results, sources: st } = await searchStock({
        q: query,
        type: type as "video" | "image" | "music" | "sfx",
        page: nextPage,
        dur,
        genre,
        license,
        orientation: orientation as "any" | "landscape" | "portrait",
        ...(dur === "custom" ? { dmin: Math.max(0, Math.min(cmin, cmax)), dmax: Math.max(1, Math.max(cmin, cmax)) } : {}),
        pexelsKey: keys.pexels || undefined,
        pixabayKey: keys.pixabay || undefined,
        pixabayOptIn: useSettings.getState().pixabayOptIn,
        openverseKey: keys.openverse || undefined,
      });
      if (seq !== searchSeqRef.current) return;
      setSources(st ?? null);
      handlePixabayNote(st);
      setItems((prev) => {
        const base = prev ?? [];
        const seen = new Set(base.map((p) => p.id));
        return [...base, ...results.filter((r) => !seen.has(r.id))];
      });
      setPage(nextPage);
      setHasMore(results.length >= 12);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }

  // Busca inicial automática ao trocar de aba se ainda não buscou
  useEffect(() => {
    if (!isSticker && items === null && !searchedRef.current) {
      const defaultQ =
        type === "music"
          ? "instrumental background beat"
          : type === "video"
          ? "nature drone background"
          : type === "sfx"
          ? "whoosh transition"
          : "wallpaper background";
      void searchDirect(defaultQ, type, dur, genre);
    }
  }, [type]);

  async function addStock(st: StockItem) {
    setAdding(st.id);
    try {
      const isAud = Boolean(st.audio);
      const isStick = type === "sticker";
      const catName = isAud
        ? type === "sfx"
          ? "Efeitos Sonoros"
          : "Músicas"
        : isStick
        ? "Figurinhas / Stickers"
        : type === "video"
        ? "Vídeos"
        : "Imagens / Fotos";

      const catFolder = useProject.getState().getOrCreateCategoryFolder(catName);
      const blob = await downloadStockFile(st.url);
      const ext = isAud ? "mp3" : isStick ? "png" : type === "video" ? "mp4" : "jpg";
      const meta = await registry.importFile(blob, `${st.title || "midia"}.${ext}`);

      addMedia({
        ...meta,
        source: "stock",
        stockUrl: st.url,
        folderId: catFolder.id,
        license: st.license,
        licenseLabel: st.license,
        creator: st.creator,
      });

      addClipFromMedia(meta.id);
      useProject.getState().setCurrentFolderId(catFolder.id);
      window.dispatchEvent(new CustomEvent("galaxycut:navmedia", { detail: { folderId: catFolder.id } }));
      toast.success(t("st.addedToTimeline"));
    } catch {
      toast.error(t("st.errorDownload"));
    } finally {
      setAdding(null);
    }
  }

  function handleOpenPreview(it: StockItem) {
    // v9.2: clicar num resultado abre SÓ o modal de prévia (grande). A barra
    // do player da biblioteca NÃO abre mais junto — ela ficava na frente do
    // vídeo e atrapalhava a prévia que a pessoa acabou de pedir.
    setPreviewItem(it);
    setPreviewOpen(true);
  }

  async function addSticker(emoji: string) {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 256, 256);
    ctx.font = "180px 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(emoji, 128, 138);

    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!blob) return;

    const catFolder = useProject.getState().getOrCreateCategoryFolder("Figurinhas / Stickers");
    const meta = await registry.importFile(blob, `emoji-${emoji}.png`);
    addMedia({
      ...meta,
      source: "sticker",
      folderId: catFolder.id,
    });
    addClipFromMedia(meta.id);
    useProject.getState().setCurrentFolderId(catFolder.id);
    window.dispatchEvent(new CustomEvent("galaxycut:navmedia", { detail: { folderId: catFolder.id } }));
    toast.success(t("ss.addedEmoji", { emoji }));
  }

  const activeTab = TYPE_TABS.find((t) => t.id === type) ?? TYPE_TABS[0];

  // Itens para exibir (Favoritos ou Busca)
  let displayItems: StockItem[] | null = items;
  if (onlyFavorites) {
    displayItems = favoriteItems.map((fav) => ({
      id: fav.id,
      title: fav.title,
      url: fav.url || "",
      thumb: fav.thumb || "",
      duration: fav.duration || 0,
      provider: fav.provider || "Stock",
      license: fav.license || "cc0",
      creator: fav.creator,
      audio: fav.kind === "music" || fav.kind === "sfx",
    }));
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[#0c1017]">
      {/* v9.4.1: aviso honesto — as fontes de busca são limitadas; o caminho
          pro conteúdo ilimitado é pesquisar no Google e arrastar pra cá (ou
          baixar e importar). Dispensável (fica no localStorage). */}
      {(() => {
        let dismissed = false;
        try {
          dismissed = localStorage.getItem("galaxycut_search_notice_v1") === "1";
        } catch {
          /* noop */
        }
        if (noticeHidden || dismissed) return null;
        return (
          <div className="flex shrink-0 items-start gap-2 border-b border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold leading-tight text-amber-200">{t("ss.limitedTitle")}</p>
              <p className="mt-0.5 text-[9px] leading-snug text-amber-200/70">{t("ss.limitedDesc")}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setNoticeHidden(true);
                try {
                  localStorage.setItem("galaxycut_search_notice_v1", "1");
                } catch {
                  /* noop */
                }
              }}
              className="flex shrink-0 items-center gap-1 rounded border border-amber-500/40 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300 transition hover:bg-amber-500/20"
            >
              {t("ss.limitedOk")} <X className="h-2.5 w-2.5" />
            </button>
          </div>
        );
      })()}
      {/* ==================== CABEÇALHO COMPACTO FIXO ==================== */}
      <div className="shrink-0 border-b border-[#1c2430] p-2 space-y-1.5 bg-[#0f141d]">
        {/* Linha 1: Abas de Tipo (Vídeo, Música, Efeito, Foto, Sticker) */}
        <div className="grid grid-cols-5 gap-1">
          {TYPE_TABS.map((tb) => {
            const Icon = tb.icon;
            const active = type === tb.id && !onlyFavorites;
            return (
              <button
                key={tb.id}
                type="button"
                onClick={() => {
                  setType(tb.id);
                  setOnlyFavorites(false);
                  setItems(null);
                  setTranslated(null);
                  searchedRef.current = false;
                }}
                className={`flex items-center justify-center gap-1 rounded-md border py-1 px-1 transition text-center ${
                  active
                    ? "border-[var(--gc-accent)] bg-[var(--gc-accent-10)] text-[var(--gc-accent)] font-semibold shadow-xs"
                    : "border-[#232d3d] bg-[#121722] text-zinc-400 hover:border-[#3a4759] hover:text-zinc-200"
                }`}
                title={tb.label}
                aria-label={tb.label}
                aria-pressed={active}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="text-[10px] truncate leading-none">{tb.label}</span>
              </button>
            );
          })}
        </div>

        {/* Linha 2: Barra de Busca + Botão Favoritos + Botão Filtros */}
        <div className="flex items-center gap-1.5">
          <form
            onSubmit={(e) => {
              searchedRef.current = true;
              void search(e);
            }}
            className="flex flex-1 items-center gap-1 min-w-0"
          >
            <div className="relative flex-1 min-w-0">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  onlyFavorites
                    ? "Filtrar favoritos..."
                    : isShortsMode
                    ? "Trilha instrumental de fundo..."
                    : activeTab.ph
                }
                aria-label={t("ss.search")}
                className="h-7 border-[#2a3546] bg-[#121722] text-xs text-zinc-200 placeholder:text-zinc-600 pl-2 pr-7"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    searchedRef.current = false;
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 text-xs"
                  aria-label={t("a11y.clearSearch")}
                  title={t("a11y.clearSearch")}
                >
                  ×
                </button>
              )}
            </div>

            <Button
              type="submit"
              size="icon"
              className="h-7 w-7 shrink-0 bg-[var(--gc-accent)] text-black hover:bg-[var(--gc-accent-hover)] rounded-md font-bold"
              aria-label={t("ss.search")}
              title={t("ss.search")}
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            </Button>
          </form>

          {/* Botão ⭐ Meus Favoritos */}
          <button
            type="button"
            onClick={() => setOnlyFavorites((f) => !f)}
            className={`flex h-7 items-center gap-1 shrink-0 rounded-md border px-2 text-xs transition ${
              onlyFavorites
                ? "border-amber-400 bg-amber-400/20 text-amber-300 font-bold shadow-[0_0_8px_rgba(251,191,36,0.3)]"
                : "border-[#2a3546] bg-[#121722] text-zinc-400 hover:border-amber-400/50 hover:text-amber-300"
            }`}
            title={t("a11y.showFavorites")}
            aria-label={t("a11y.showFavorites")}
            aria-pressed={onlyFavorites}
          >
            <Star className={`h-3.5 w-3.5 ${onlyFavorites ? "fill-amber-400 text-amber-400" : ""}`} />
            <span className="text-[11px] font-semibold">{favoriteItems.length}</span>
          </button>

          {/* Toggle de Filtros Avançados (v9.2: agora em TODAS as abas de
              busca — vídeo/foto também ganham licença e orientação) */}
          {!isSticker && !onlyFavorites && (
            <button
              type="button"
              onClick={() => setShowFilters((s) => !s)}
              className={`flex h-7 w-7 items-center justify-center shrink-0 rounded-md border transition ${
                showFilters || genre !== "all" || dur !== "any" || license !== "any" || orientation !== "any"
                  ? "border-[var(--gc-accent)] bg-[var(--gc-accent-10)] text-[var(--gc-accent)]"
                  : "border-[#2a3546] bg-[#121722] text-zinc-400 hover:text-zinc-200"
              }`}
              title={t("ss.advFilters")}
              aria-label={t("ss.advFilters")}
              aria-pressed={showFilters}
              aria-expanded={showFilters}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {(type === "image" || type === "video") && !onlyFavorites && (
        <label htmlFor="ss-pixabay-optin" className="flex shrink-0 cursor-pointer items-center gap-2 border-b border-[#1c2430] bg-[#0f141d] px-2.5 py-1.5">
          <input
            id="ss-pixabay-optin"
            type="checkbox"
            checked={pixabayOptIn}
            onChange={(e) => {
              if (e.target.checked) setPixabayAsk(true);
              else useSettings.getState().set({ pixabayOptIn: false });
            }}
            className="h-3.5 w-3.5 shrink-0 accent-emerald-500"
          />
          <span className="text-[11px] text-zinc-300">{t("ss.pixabayInclude")}</span>
        </label>
      )}
      <AlertDialog open={pixabayAsk} onOpenChange={setPixabayAsk}>
        <AlertDialogContent className="border-[#232d3d] bg-[#121722] text-zinc-200">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("ss.pixabayTitle")}</AlertDialogTitle>
            <AlertDialogDescription className="text-zinc-400">{t("ss.pixabayDesc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-[#2a3546] bg-transparent text-zinc-300 hover:bg-[#1a2231] hover:text-white">
              {t("ss.pixabayCancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-emerald-500 font-semibold text-black hover:bg-emerald-400"
              onClick={() => {
                useSettings.getState().set({ pixabayOptIn: true });
                setPixabayAsk(false);
                searchedRef.current = true;
                void search();
              }}
            >
              {t("ss.pixabayOk")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* Limite justo excedido: espera com contagem + chave própria passo a passo */}
      <AlertDialog open={pixabayLimit !== null} onOpenChange={(open) => { if (!open) setPixabayLimit(null); }}>
        <AlertDialogContent className="border-[#232d3d] bg-[#121722] text-zinc-200">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("ss.pixabayLimitTitle")}</AlertDialogTitle>
            <AlertDialogDescription className="whitespace-pre-line text-zinc-400">
              {pixabayLimit
                ? `${t(pixabayLimit.queued ? "ss.pixabayLimitQueued" : "ss.pixabayLimitWait", { seconds: pixabayLimit.seconds })}\n\n${t("ss.pixabayOwnKeySteps")}`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-wrap gap-2">
            <AlertDialogCancel className="border-[#2a3546] bg-transparent text-zinc-300 hover:bg-[#1a2231] hover:text-white">
              {t("ss.pixabayClose")}
            </AlertDialogCancel>
            <Button
              variant="outline"
              className="border-[#2a3546] bg-transparent text-zinc-200 hover:bg-[#1a2231] hover:text-white"
              onClick={() => {
                setPixabayLimit(null);
                window.dispatchEvent(new CustomEvent("galaxycut:opensettings"));
              }}
            >
              {t("ss.pixabayOpenSettings")}
            </Button>
            <AlertDialogAction
              className="bg-emerald-500 font-semibold text-black hover:bg-emerald-400"
              onClick={() => window.open("https://pixabay.com/api/docs/", "_blank", "noopener,noreferrer")}
            >
              {t("ss.pixabayGetKey")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* ==================== ÁREA DE CONTEÚDO ROLÁVEL (100% VISÍVEL) ==================== */}
      <div className="min-h-0 flex-1 overflow-y-auto p-2 timeline-scroll space-y-2">
        {/* v9.4: a sub-aba "Figurinhas (PNG)" foi REMOVIDA (duplicava a aba
            Foto — a busca de imagens cobre os mesmos PNGs); fica só Emojis */}
        {isSticker && !onlyFavorites && (
          <div className="space-y-1 shrink-0">
            <div className="flex gap-1 overflow-x-auto pb-1 timeline-scroll">
              <button
                type="button"
                onClick={() => setEmojiCat("all")}
                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] transition ${
                  emojiCat === "all"
                    ? "border-[var(--gc-accent)] bg-[var(--gc-accent-10)] text-[var(--gc-accent)] font-semibold"
                    : "border-[#2a3546] bg-[#121722] text-zinc-300 hover:border-[var(--gc-accent-60)]"
                }`}
              >
                ⭐ Todas
              </button>
              {STICKER_SETS.map((set) => (
                <button
                  key={set.key}
                  type="button"
                  onClick={() => setEmojiCat(set.key)}
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] transition ${
                    emojiCat === set.key
                      ? "border-[var(--gc-accent)] bg-[var(--gc-accent-10)] text-[var(--gc-accent)] font-semibold"
                      : "border-[#2a3546] bg-[#121722] text-zinc-300 hover:border-[var(--gc-accent-60)]"
                  }`}
                >
                  {set.emojis[0]} {t(`ss.cat.${set.key}`)}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* EFEITOS SONOROS: chips rápidos */}
        {type === "sfx" && !onlyFavorites && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-wide text-zinc-500">
              <span className="flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-emerald-400" /> Efeitos Populares
              </span>
            </div>
            <div className="flex gap-1 overflow-x-auto pb-1 timeline-scroll">
              {SFX_EXAMPLES.map((ex) => (
                <button
                  key={ex.q}
                  type="button"
                  onClick={() => {
                    setQuery(ex.q);
                    searchedRef.current = true;
                    void searchDirect(ex.q, "sfx", dur, genre);
                  }}
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] transition ${
                    query === ex.q
                      ? "border-emerald-500 bg-emerald-500/20 text-emerald-300 font-medium"
                      : "border-[#2a3546] bg-[#121722] text-zinc-300 hover:border-emerald-500/60 hover:text-white"
                  }`}
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* MÚSICAS: estilos instrumentais & gêneros */}
        {showGenre && !onlyFavorites && (
          <div className="space-y-1.5">
            {/* Chips de estilos instrumentais */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1 timeline-scroll">
              <span className="shrink-0 text-[10px] font-bold text-amber-400 flex items-center gap-1">
                <Flame className="h-3.5 w-3.5" /> Estilos:
              </span>
              {SHORTS_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setShortsVibe(cat.id);
                    const targetGenre = cat.id === "all" ? "shorts" : `shorts_${cat.id}`;
                    setGenre(targetGenre);
                    searchedRef.current = true;
                    void searchDirect(
                      query || (cat.id === "all" ? "instrumental background beat" : cat.searchTerms),
                      "music",
                      dur,
                      targetGenre
                    );
                  }}
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] transition flex items-center gap-1 ${
                    shortsVibe === cat.id && genre.startsWith("shorts")
                      ? "border-amber-400 bg-amber-400/20 text-amber-200 font-semibold shadow-xs"
                      : "border-[#2a3546] bg-[#121722] text-zinc-300 hover:border-amber-400/60 hover:text-white"
                  }`}
                >
                  <span>{cat.icon}</span>
                  <span>{cat.label}</span>
                </button>
              ))}
            </div>

            {/* Gêneros Tradicionais */}
            {showFilters && (
              <div className="rounded-lg border border-[#232d3d] bg-[#101520] p-2 space-y-1.5">
                <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-zinc-400">
                  <Music4 className="h-3 w-3 text-amber-400" /> Todos os Gêneros
                </div>
                <div className="flex flex-wrap gap-1">
                  {GENRES.map((g) => {
                    const active = genre === g.id || (g.id === "shorts" && genre.startsWith("shorts"));
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setGenre(g.id);
                          searchedRef.current = true;
                          void searchDirect(query || (g.id === "all" ? "instrumental music" : g.label), "music", dur, g.id);
                        }}
                        className={`rounded-md border px-2 py-0.5 text-[10px] transition ${
                          active
                            ? "border-[var(--gc-accent)] bg-[var(--gc-accent-10)] text-[var(--gc-accent)] font-semibold"
                            : "border-[#232d3d] bg-[#121722] text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {g.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Filtros de Duração (quando ativado) */}
        {showFilters && showDur && !onlyFavorites && (
          <div className="rounded-lg border border-[#232d3d] bg-[#101520] p-2 space-y-1">
            <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-zinc-400">
              <Clock className="h-3 w-3 text-sky-400" /> Duração do Áudio/Vídeo
            </div>
            <div className="flex flex-wrap gap-1">
              {DURATIONS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setDur(d.id);
                    searchedRef.current = true;
                    void searchDirect(query, type, d.id, genre);
                  }}
                  className={`rounded-md border px-2 py-0.5 text-[10px] transition ${
                    dur === d.id
                      ? "border-[var(--gc-accent)] bg-[var(--gc-accent-10)] text-[var(--gc-accent)] font-semibold"
                      : "border-[#232d3d] bg-[#121722] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
            {dur === "custom" && (
              <div className="flex items-center gap-2 pt-1">
                <span className="text-[9px] text-zinc-500">De</span>
                <input
                  type="number"
                  min={0}
                  max={3600}
                  aria-label={t("a11y.minDurationSec")}
                  value={cmin}
                  onChange={(e) => setCmin(Math.max(0, Math.min(3600, Number(e.target.value) || 0)))}
                  className="h-6 w-16 rounded border border-[#2a3546] bg-[#121722] px-1.5 text-center text-[10px] text-zinc-200"
                />
                <span className="text-[9px] text-zinc-500">a</span>
                <input
                  type="number"
                  min={1}
                  max={3600}
                  aria-label={t("a11y.maxDurationSec")}
                  value={cmax}
                  onChange={(e) => setCmax(Math.max(1, Math.min(3600, Number(e.target.value) || 1)))}
                  className="h-6 w-16 rounded border border-[#2a3546] bg-[#121722] px-1.5 text-center text-[10px] text-zinc-200"
                />
                <span className="text-[9px] text-zinc-500">segundos</span>
                <button
                  type="button"
                  onClick={() => {
                    searchedRef.current = true;
                    void searchDirect(query, type, dur, genre);
                  }}
                  className="ml-auto rounded-md border border-[var(--gc-accent-40)] bg-[var(--gc-accent-10)] px-2 py-0.5 text-[10px] font-medium text-[var(--gc-accent)]"
                >
                  Aplicar
                </button>
              </div>
            )}
          </div>
        )}

        {/* v9.4 — SAÚDE DAS FONTES da última busca: quem respondeu, quem caiu */}
        {!isSticker && sources && sources.length > 0 && !loading && !onlyFavorites && (
          <div className="flex flex-wrap items-center gap-1.5">
            {sources.map((src) => (
              <span
                key={src.name}
                title={src.ok ? t("a11y.sourceOk", { name: src.name, n: src.n }) : t("a11y.sourceDown", { name: src.name })}
                className={`flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] ${
                  src.ok
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                    : "border-red-500/30 bg-red-500/10 text-red-400"
                }`}
              >
                {src.ok ? "✓" : "✕"} {src.name}
                {src.ok && src.n > 0 && <b className="font-mono">{src.n}</b>}
              </span>
            ))}
          </div>
        )}

        {/* v9.2 — FILTROS AVANÇADOS: licença + orientação (vídeo/foto) */}
        {showFilters && !isSticker && !onlyFavorites && (type === "video" || type === "image") && (
          <div className="rounded-lg border border-[#232d3d] bg-[#101520] p-2 space-y-2">
            <div className="space-y-1">
              <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-zinc-400">
                <Sparkles className="h-3 w-3 text-emerald-400" /> {t("ss.license")}
              </div>
              <div className="flex flex-wrap gap-1">
                {(["any", "free", "credit"] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => {
                      setLicense(l);
                      searchedRef.current = true;
                      void searchDirect(query, type, dur, genre);
                    }}
                    className={`rounded-md border px-2 py-0.5 text-[10px] transition ${
                      license === l
                        ? "border-emerald-500 bg-emerald-500/20 text-emerald-300 font-semibold"
                        : "border-[#232d3d] bg-[#121722] text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {t(`ss.lic.${l}`)}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-zinc-400">
                <ImageIcon className="h-3 w-3 text-sky-400" /> {t("ss.orientation")}
              </div>
              <div className="flex flex-wrap gap-1">
                {(["any", "landscape", "portrait"] as const).map((o) => (
                  <button
                    key={o}
                    type="button"
                    onClick={() => {
                      setOrientation(o);
                      searchedRef.current = true;
                      void searchDirect(query, type, dur, genre);
                    }}
                    className={`rounded-md border px-2 py-0.5 text-[10px] transition ${
                      orientation === o
                        ? "border-sky-500 bg-sky-500/20 text-sky-300 font-semibold"
                        : "border-[#232d3d] bg-[#121722] text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {t(`ss.ori.${o}`)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Emojis Prontos (filtrados pela categoria escolhida) */}
        {isSticker && !onlyFavorites && (
          <div className="space-y-3">
            {STICKER_SETS.filter((set) => emojiCat === "all" || set.key === emojiCat).map((set) => (
              <div key={set.key}>
                <p className="mb-1 text-[9px] font-semibold uppercase tracking-wide text-zinc-500">{t(`ss.cat.${set.key}`)}</p>
                <div className="grid grid-cols-8 gap-1">
                  {set.emojis.map((e) => (
                    <button
                      key={e}
                      type="button"
                      onClick={() => addSticker(e)}
                      className="flex aspect-square items-center justify-center rounded-lg border border-[#232d3d] bg-[#0e1320] text-xl transition hover:scale-110 hover:border-[var(--gc-accent)] hover:bg-[var(--gc-accent-10)]"
                      title={e}
                    >
                      {e}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tradução PT -> EN */}
        {translated && (
          <p className="rounded border border-[#1e2633] bg-[#0e1320] px-2 py-1 text-[10px] text-zinc-400">
            🔍 {t("ss.searchedFor")}: <strong className="text-zinc-200">{translated}</strong>
          </p>
        )}

        {/* Loading Spinner */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-10 gap-2 text-zinc-400">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--gc-accent)]" />
            <span className="text-xs">{t("ss.searching")}...</span>
          </div>
        )}

        {/* ==================== GRID DE RESULTADOS (VÍDEOS, MÚSICAS, IMAGENS) ==================== */}
        {!loading && displayItems && displayItems.length > 0 && (
          <div className={`grid gap-2 ${isSticker ? "grid-cols-3" : "grid-cols-1 xs:grid-cols-2"}`}>
            {displayItems.map((it) => {
              const lv = licenseLevel(it.license);
              const ls = LICENSE_STYLE[lv];
              const isVideoTile = (type === "video" || !it.audio) && !isSticker && type !== "image";
              const isAudioTile = Boolean(it.audio);
              const curated = "badge" in it ? (it as CuratedShortsTrack) : undefined;
              const starred = isFavorite(it.id);

              return (
                <div
                  key={it.id}
                  className="group relative flex flex-col overflow-hidden rounded-xl border border-[#232d3d] bg-[#121722] hover:border-[#3d4f68] transition shadow-md"
                  onMouseEnter={() => isVideoTile && setHoverVideo(it.id)}
                  onMouseLeave={() => setHoverVideo((v) => (v === it.id ? null : v))}
                >
                  {/* Miniatura / Player Viewport */}
                  <div
                    className={`relative ${isSticker ? "aspect-square" : "aspect-video"} ${
                      isSticker ? "bg-[#0a0d14]" : "bg-black"
                    } cursor-pointer overflow-hidden flex items-center justify-center`}
                    onClick={() => handleOpenPreview(it)}
                  >
                    {it.thumb ? (
                      <img
                        src={it.thumb}
                        alt={it.title}
                        loading="lazy"
                        className={`h-full w-full ${isSticker ? "object-contain p-2" : "object-cover"} transition duration-300 group-hover:scale-105`}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1c1809] to-[#0a0d14]">
                        {isAudioTile ? <Music2 className="h-8 w-8 text-amber-400/80" /> : <Film className="h-8 w-8 text-emerald-400/80" />}
                      </div>
                    )}

                    {isVideoTile && <VideoPreviewLayer item={it} active={hoverVideo === it.id} />}

                    {/* Botão de Estrela (Favorito) no canto superior direito */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        const resolvedKind = it.audio ? (type === "sfx" ? "sfx" : "music") : isSticker ? "sticker" : isVideoTile ? "video" : "image";
                        toggleFavorite(it, resolvedKind);
                      }}
                      className={`absolute right-1.5 top-1.5 z-30 flex h-6 w-6 items-center justify-center rounded-md border transition ${
                        starred
                          ? "border-amber-400 bg-amber-400 text-black shadow-md scale-105"
                          : "border-black/50 bg-black/60 text-zinc-300 hover:border-amber-400 hover:text-amber-300"
                      }`}
                      title={starred ? t("a11y.unfavorite") : t("a11y.favorite")}
                      aria-label={starred ? t("a11y.unfavorite") : t("a11y.favorite")}
                      aria-pressed={starred}
                    >
                      <Star className={`h-3.5 w-3.5 ${starred ? "fill-black text-black" : ""}`} />
                    </button>

                    {/* Botão de Adicionar (+) no canto superior esquerdo */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        void addStock(it);
                      }}
                      disabled={adding === it.id}
                      className="absolute left-1.5 top-1.5 z-30 flex h-6 w-6 items-center justify-center rounded-md border border-white/20 bg-black/70 text-[var(--gc-accent)] shadow transition hover:scale-110 hover:bg-[var(--gc-accent)] hover:text-black font-bold"
                      title={t("a11y.addToTimelinePlus")}
                      aria-label={t("mp.addToTimeline")}
                    >
                      {adding === it.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" strokeWidth={3} />
                      )}
                    </button>

                    {/* Selo de Licença */}
                    <span
                      className={`absolute left-1.5 bottom-1.5 rounded border px-1 py-px text-[8px] font-semibold backdrop-blur-sm ${ls.cls}`}
                    >
                      {(it.license || "CC0").toUpperCase()}
                    </span>

                    {/* Duração */}
                    {Boolean(it.duration && it.duration > 0) && (
                      <span className="absolute right-1.5 bottom-1.5 rounded bg-black/80 px-1 py-0.5 font-mono text-[9px] tabular-nums text-zinc-200 backdrop-blur-sm">
                        {fmtDur(it.duration ?? 0)}
                      </span>
                    )}

                    {/* Badge de Destaque / Curado */}
                    {curated?.badge && (
                      <span className="absolute left-9 top-1.5 rounded bg-amber-400 text-black px-1.5 py-px text-[8px] font-bold shadow-xs">
                        {curated.badge}
                      </span>
                    )}

                    {/* Overlay de PLAY para Ver Prévia */}
                    {(isAudioTile || isVideoTile) && (
                      <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/40 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100 backdrop-blur-[1px]">
                        <div className="flex items-center gap-1.5 rounded-full border border-white/40 bg-black/85 px-3 py-1.5 text-xs font-bold text-white shadow-xl transition hover:scale-105 hover:bg-[var(--gc-accent)] hover:text-black">
                          <Play className="h-3.5 w-3.5 fill-current" />
                          <span>Prévia</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Informações da Mídia Abaixo da Miniatura */}
                  {!isSticker && (
                    <div className="p-2 flex flex-col justify-between gap-1">
                      <p className="truncate text-xs font-semibold text-zinc-200" title={it.title}>
                        {it.title}
                      </p>
                      <div className="flex items-center justify-between text-[10px] text-zinc-400">
                        <span className="truncate">{curated?.vibeLabel || it.provider}</span>
                        {it.creator && <span className="truncate text-zinc-500 max-w-[80px]">• {it.creator}</span>}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* v9.2 — CARREGAR MAIS: próxima página das fontes (mais conteúdo além
            dos primeiros ~20 resultados de cada busca) */}
        {!loading && !onlyFavorites && !isSticker && hasMore && displayItems && displayItems.length > 0 && (
          <div className="flex justify-center py-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadMore()}
              disabled={loadingMore}
              className="h-8 gap-1.5 border-[#2a3546] bg-[#121722] px-4 text-xs text-zinc-300 hover:border-[var(--gc-accent-60)] hover:text-white"
            >
              {loadingMore ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              {t("ss.loadMore")}
            </Button>
          </div>
        )}

        {/* Sem resultados — oferece buscas populares em vez de só "tente outra palavra" */}
        {!loading && displayItems && displayItems.length === 0 && (
          <div className="rounded-xl border border-[#232d3d] bg-[#101520] p-5 text-center space-y-2.5 my-4">
            <p className="text-sm font-semibold text-zinc-300">
              {onlyFavorites ? "Nenhum favorito encontrado" : "Nenhum resultado encontrado"}
            </p>
            <p className="text-xs text-zinc-500 leading-relaxed">
              {onlyFavorites
                ? "Clique no ícone de estrela (⭐) em qualquer vídeo, música ou efeito para salvar aqui!"
                : "As fontes online podem oscilar — tente um destes termos populares (funcionam em português ou inglês):"}
            </p>
            {!onlyFavorites && !isSticker && (
              <div className="flex flex-wrap justify-center gap-1.5">
                {(type === "sfx" ? SFX_EXAMPLES : type === "music" ? MUSIC_EXAMPLES : type === "video" ? VIDEO_EXAMPLES : IMAGE_EXAMPLES)
                  .slice(0, 6)
                  .map((ex) => (
                    <button
                      key={ex.q}
                      type="button"
                      onClick={() => {
                        setQuery(ex.q);
                        searchedRef.current = true;
                        void searchDirect(ex.q, type, dur, genre);
                      }}
                      className="rounded-full border border-[#2a3546] bg-[#121722] px-2.5 py-1 text-[10px] text-zinc-300 transition hover:border-[var(--gc-accent-60)] hover:text-white"
                    >
                      {ex.label}
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal de Prévia Grande de Vídeo e Áudio */}
      <StockPreviewModal
        item={previewItem}
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        onAddStock={addStock}
      />
    </div>
  );
}

// ---------- prévia de VÍDEO no resultado da busca (passe o mouse e toca, mudo) ----------
function VideoPreviewLayer({ item, active }: { item: StockItem; active: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!active) {
      const v = hostRef.current?.querySelector("video");
      if (v) {
        v.pause();
        v.removeAttribute("src");
        v.load();
      }
      hostRef.current?.replaceChildren();
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      if (cancelled || !hostRef.current) return;
      // v9.4: resolve a URL JOGÁVEL antes de alimentar o player — itens do
      // Internet Archive chegam como PÁGINA HTML (details/…), e o vídeo antigo
      // ficava PRETO tentando decodificar uma página. Falha → mantém o thumb.
      void resolveStockPlayable(item).then((url) => {
        if (cancelled || !url || !hostRef.current) return;
        const v = document.createElement("video");
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        v.preload = "auto";
        // contain em vez de cover: vídeo vertical aparece INTEIRO (com barra),
        // não cortado/achatado na moldura 16:9 do card
        v.className = "absolute inset-0 h-full w-full bg-black object-contain";
        v.src = url;
        void v.play().catch(() => undefined);
        hostRef.current.replaceChildren(v);
      });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [active, item]);
  return <div ref={hostRef} className="absolute inset-0" aria-hidden />;
}
