// GalaxyCut — painel esquerdo: mídia (com pastas, recortar/copiar/colar, gravação de voz!), texto/legendas e busca online
"use client";

import { t as tr } from "@/lib/editor/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useProject, usePlayback } from "@/lib/editor/store";
import { engine } from "@/lib/editor/playback";
import { registry } from "@/lib/editor/media";
import { useSubtitleJob } from "@/lib/editor/subtitles";
import {
  CAPTION_PRESETS,
  MediaFolder,
  MediaMeta,
  EFFECT_CATALOG,
  EffectMeta,
  ANIMATIONS_IN,
  ANIMATIONS_OUT,
  ANIMATIONS_COMBO,
  AnimationInType,
  AnimationOutType,
  AnimationComboType,
  uid,
  makeClip,
  defaultTextProps,
} from "@/lib/editor/types";
import { gcDrag } from "@/lib/editor/dnd";
import { detectAndParse } from "@/lib/editor/textImport";
import { useLibPlayer } from "@/lib/editor/libPlayer";
import { toast } from "sonner";
import {
  Upload, FolderOpen, FolderPlus, Folder, ChevronRight, ArrowLeft, Trash2, Plus, Type, Sparkles,
  Search, Film, ImageIcon, Music2, Loader2, PlusCircle, Mic, Play as PlayIcon,
  Pencil, Check, X, Wand2, Star, FileText, Scissors,
} from "lucide-react";
import { SubtitleDialog } from "./SubtitleDialog";
import { StockSearch } from "./StockSearch";
import { LibraryPlayerBar } from "./LibraryPlayerBar";
import { openTrimDialog, trimAutoDismissed } from "./TrimDialog";
import { RecordDialog } from "./RecordDialog";
import { ConvertMediaDialog } from "./ConvertMediaDialog";
import { useT } from "@/lib/editor/i18n";
import { PresetPreview } from "./PresetPreview";
import { useFavorites } from "@/lib/editor/favorites";
import { downloadStockFile, resolveIaFile } from "@/lib/editor/stockClient";
import { FxTile } from "./FxTile";

const MEDIA_DND_TYPE = "application/x-galaxycut-media";

/** categorias dos efeitos (chip de filtro) — v9.2: + Pessoas & Beleza */
const EFFECT_CATEGORIES: { id: "all" | "motion" | "retro" | "light" | "stylize" | "people"; label: string }[] = [
  { id: "all", label: "Todos" },
  { id: "motion", label: "Impacto" },
  { id: "people", label: "Pessoas" },
  { id: "retro", label: "Retrô" },
  { id: "light", label: "Luz" },
  { id: "stylize", label: "Cinema" },
];

/** filtros da aba Mídia (achar vídeo/áudio/imagem fácil) */
const KIND_FILTERS: { id: "all" | "video" | "audio" | "image"; key: string }[] = [
  { id: "all", key: "mp.all" },
  { id: "video", key: "mp.videos" },
  { id: "audio", key: "mp.audios" },
  { id: "image", key: "mp.images" },
];

function fmtDur(d: number) {
  if (!isFinite(d)) return "—";
  const m = Math.floor(d / 60);
  const s = Math.floor(d % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function MediaPanel() {
  const t = useT();
  const media = useProject((s) => s.media);
  const folders = useProject((s) => s.folders);
  const addMedia = useProject((s) => s.addMedia);
  const removeMedia = useProject((s) => s.removeMedia);
  const addClipFromMedia = useProject((s) => s.addClipFromMedia);
  const addTextClip = useProject((s) => s.addTextClip);
  const createFolder = useProject((s) => s.createFolder);
  const renameFolder = useProject((s) => s.renameFolder);
  const deleteFolder = useProject((s) => s.deleteFolder);

  const openLibPlayer = useLibPlayer((s) => s.open);
  const [importing, setImporting] = useState(0);
  const [confirmRemove, setConfirmRemove] = useState<MediaMeta | null>(null);
  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState<MediaFolder | null>(null);

  /** navegação de pastas: null = raiz */
  const currentFolderId = useProject((s) => s.currentFolderId);
  const setCurrentFolderId = useProject((s) => s.setCurrentFolderId);
  const [activeTab, setActiveTab] = useState("media");

  useEffect(() => {
    const handleNav = (e: CustomEvent<{ folderId?: string }>) => {
      setActiveTab("media");
      if (e.detail?.folderId !== undefined) {
        setCurrentFolderId(e.detail.folderId);
      }
    };
    window.addEventListener("galaxycut:navmedia", handleNav as EventListener);
    return () => window.removeEventListener("galaxycut:navmedia", handleNav as EventListener);
  }, [setCurrentFolderId]);

  /** diálogo de criar pasta */
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  /** renomeando pasta */
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renamingFolderName, setRenamingFolderName] = useState("");

  /** drag & drop de arquivos e pastas no painel */
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [detectedFolder, setDetectedFolder] = useState<string | null>(null);
  const dragCounter = useRef(0);

  /** mídia selecionada no painel */
  const [selMedia, setSelMedia] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<"all" | "video" | "audio" | "image">("all");
  const [recordOpen, setRecordOpen] = useState(false);
  const [convertDialogOpen, setConvertDialogOpen] = useState(false);
  const [convertMediaList, setConvertMediaList] = useState<MediaMeta[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);

  const isFavorite = useFavorites((s) => s.isFavorite);
  const toggleFavorite = useFavorites((s) => s.toggleFavorite);
  const syncFavorites = useFavorites((s) => s.syncToProjectFolders);
  /** v9.2: chip de categoria ativo na aba de efeitos (com prévia animada) */
  const [fxCategory, setFxCategory] = useState<(typeof EFFECT_CATEGORIES)[number]["id"]>("all");

  useEffect(() => {
    syncFavorites();
  }, [syncFavorites]);

  const handleAddMediaToTimeline = async (m: MediaMeta) => {
    if (m.source === "stock" && m.stockUrl && !registry.hasBlob(m.id)) {
      toast.loading(`Baixando "${m.name}"...`, { id: `dl-${m.id}` });
      try {
        let url = m.stockUrl;
        if (m.id.includes("ia-") || (m.stockUrl && m.stockUrl.includes("archive.org/details"))) {
          const d = await resolveIaFile(m.id.replace(/^fav-ia-/, "").replace(/^ia-/, "").replace(/^fav-/, ""));
          url = d.url;
        }
        const blob = await downloadStockFile(url);
        registry.put(m.id, blob);
        toast.dismiss(`dl-${m.id}`);
        addClipFromMedia(m.id);
        toast.success(`"${m.name}" adicionado à timeline!`);
      } catch {
        toast.dismiss(`dl-${m.id}`);
        toast.error(`Falha ao baixar "${m.name}"`);
      }
    } else {
      addClipFromMedia(m.id);
    }
  };

  const applyEffectToSelection = (meta: EffectMeta) => {
    const st = useProject.getState();
    const selId = st.selectedId;
    let target = st.clips.find((c) => c.id === selId);
    if (!target || target.kind === "audio") {
      const pb = usePlayback.getState().playhead;
      target = st.clips.find(
        (c) => c.start <= pb + 0.001 && c.start + c.duration > pb - 0.001 && c.kind !== "audio"
      );
    }
    if (!target) {
      toast.info(tr("msg.selectVisualClip"));
      return;
    }
    st.addClipEffect(target.id, {
      id: uid(),
      type: meta.type,
      enabled: true,
      intensity: meta.defaultIntensity,
      speed: 1,
    });
    engine.markDirty();
    toast.success(`Efeito "${meta.name}" aplicado!`);
  };

  const applyAnimationToSelection = (type: string, kind: "in" | "out" | "combo") => {
    const st = useProject.getState();
    const selId = st.selectedId;
    let target = st.clips.find((c) => c.id === selId);
    if (!target || target.kind === "audio") {
      const pb = usePlayback.getState().playhead;
      target = st.clips.find(
        (c) => c.start <= pb + 0.001 && c.start + c.duration > pb - 0.001 && c.kind !== "audio"
      );
    }
    if (!target) {
      toast.info(tr("msg.selectClipAnim"));
      return;
    }
    const anim = target.animation || {};
    if (kind === "in") {
      st.setClipAnimation(target.id, { ...anim, inType: type as AnimationInType, inDuration: anim.inDuration ?? 0.5 });
    } else if (kind === "out") {
      st.setClipAnimation(target.id, { ...anim, outType: type as AnimationOutType, outDuration: anim.outDuration ?? 0.5 });
    } else {
      st.setClipAnimation(target.id, { ...anim, comboType: type as AnimationComboType, comboSpeed: anim.comboSpeed ?? 1 });
    }
    engine.markDirty();
    toast.success(tr("msg.animApplied"));
  };

  const currentFolder = useMemo(
    () => folders.find((f) => f.id === currentFolderId) ?? null,
    [folders, currentFolderId]
  );

  useEffect(() => {
    if (currentFolderId && !folders.some((f) => f.id === currentFolderId)) {
      setCurrentFolderId(null);
    }
  }, [folders, currentFolderId]);

  function askRemove(m: MediaMeta) {
    const used = useProject.getState().clips.filter((c) => c.mediaId === m.id).length;
    if (used > 0) setConfirmRemove(m);
    else removeMedia(m.id);
  }

  useEffect(() => {
    const del = () => {
      if (!selMedia) return;
      const m = useProject.getState().media.find((x) => x.id === selMedia);
      if (m) askRemove(m);
    };
    window.addEventListener("galaxycut:delmedia", del);
    return () => window.removeEventListener("galaxycut:delmedia", del);
  }, [selMedia]);

  async function handleFiles(files: FileList | File[], targetFolderId: string | null = currentFolderId) {
    const rawArr = Array.from(files);
    if (!rawArr.length) return;

    // textos e legendas NÃO são mídia: viram clipes de legenda na timeline
    const textFiles = rawArr.filter((f) => /\.(txt|srt|vtt|ass|ssa)$/i.test(f.name));
    const mediaFiles = rawArr.filter((f) => !textFiles.includes(f));
    let importedTexts = 0;
    for (const f of textFiles) {
      try {
        const parsed = detectAndParse(f.name, await f.text());
        if (!parsed || !parsed.cues.length) {
          toast.error(t("mp.textBad", { name: f.name }));
          continue;
        }
        const n = useProject.getState().addCueClips(parsed.cues);
        if (n > 0) importedTexts++;
      } catch {
        toast.error(t("mp.textBad", { name: f.name }));
      }
    }
    if (importedTexts > 0) {
      toast.success(t("mp.textImported", { n: importedTexts }), { description: t("mp.textImportedDesc") });
    }
    if (!mediaFiles.length) return;

    setImporting((prev) => prev + mediaFiles.length);
    let ok = 0;
    let fail = 0;
    const importedVideos: MediaMeta[] = [];

    for (const f of mediaFiles) {
      try {
        const meta = await registry.importFile(f);
        addMedia({ ...meta, folderId: targetFolderId });
        if (meta.kind === "video") {
          importedVideos.push(meta);
        }
        ok++;
      } catch (e) {
        fail++;
        console.error("import file error:", e);
      } finally {
        setImporting((n) => Math.max(0, n - 1));
      }
    }
    if (ok > 0) {
      toast.success(
        fail > 0
          ? t("mp.importedPartial", { ok, n: mediaFiles.length, fail })
          : t("mp.importedN", { n: ok })
      );

      // v9.4 — CORTE NA IMPORTAÇÃO, reformulado: modal centralizado (TrimDialog)
      // com prévia grande, forma de onda, extremidades arrastáveis, medidor dB e
      // subpartes sequenciais. "Não mostrar de novo" é respeitado; o ✂ do card
      // e o menu do clipe na timeline continuam abrindo o corte depois.
      if (importedVideos.length === 1 && mediaFiles.length === 1 && !trimAutoDismissed()) {
        const v = importedVideos[0];
        openTrimDialog({ mediaId: v.id, fromImport: true });
      } else if (importedVideos.length > 1) {
        toast.info(t("mp.partsHintMany", { n: importedVideos.length }));
      }

      // Se vídeos que NÃO são MP4 foram importados (ex: MKV, AVI, MOV, WMV, etc.),
      // pergunta se deseja converter para MP4 para máxima compatibilidade
      const nonMp4Videos = importedVideos.filter((m) => {
        const ext = (m.name.split(".").pop() || "").toLowerCase().trim();
        return ext !== "mp4";
      });

      if (nonMp4Videos.length > 0) {
        setConvertMediaList(nonMp4Videos);
        setConvertDialogOpen(true);
      }
    }
  }

  async function handleFolderUpload(files: FileList | File[]) {
    const arr = Array.from(files);
    if (!arr.length) return;

    const folderMap = new Map<string, File[]>();
    for (const f of arr) {
      const relPath = (f as File & { webkitRelativePath?: string }).webkitRelativePath || "";
      const parts = relPath.split("/").filter(Boolean);
      const topDir = parts.length > 1 ? parts[0] : "Nova pasta";
      if (!folderMap.has(topDir)) folderMap.set(topDir, []);
      folderMap.get(topDir)!.push(f);
    }

    for (const [folderName, folderFiles] of folderMap) {
      const created = createFolder(folderName, currentFolderId);
      await handleFiles(folderFiles, created.id);
      toast.success(t("mp.folderImported", { name: folderName, n: folderFiles.length }));
      setCurrentFolderId(created.id);
    }
  }

  /** Entrada de `DataTransferItem.webkitGetAsEntry()` — API legada de pastas, sem tipos no DOM lib atual. */
interface ScanEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file: (ok: (f: File) => void, err: () => void) => void;
  createReader: () => { readEntries: (ok: (entries: ScanEntry[]) => void, err: () => void) => void };
}

async function scanEntry(entry: ScanEntry, currentPath: string[]): Promise<{ file: File; folderPath: string[] }[]> {
    if (entry.isFile) {
      return new Promise((resolve) => {
        entry.file(
          (file: File) => resolve([{ file, folderPath: currentPath }]),
          () => resolve([])
        );
      });
    } else if (entry.isDirectory) {
      const dirReader = entry.createReader();
      const newPath = [...currentPath, entry.name];
      const readSubEntries = (): Promise<ScanEntry[]> => {
        return new Promise((resolve) => {
          dirReader.readEntries(
            (results: ScanEntry[]) => {
              if (!results || !results.length) resolve([]);
              else {
                readSubEntries().then((more) => resolve([...results, ...more]));
              }
            },
            () => resolve([])
          );
        });
      };
      const subEntries = await readSubEntries();
      const nested = await Promise.all(subEntries.map((sub) => scanEntry(sub, newPath)));
      return nested.flat();
    }
    return [];
  }

  async function handlePanelDrop(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current = 0;
    setIsDraggingOver(false);
    setDetectedFolder(null);

    const isInternalMedia = e.dataTransfer.types.includes(MEDIA_DND_TYPE);
    if (isInternalMedia) return;

    const items = e.dataTransfer.items;
    const scanned: { file: File; folderPath: string[] }[] = [];
    const detectedFoldersList: string[] = [];

    if (items && items.length > 0) {
      const promises: Promise<{ file: File; folderPath: string[] }[]>[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind !== "file") continue;
        if (typeof item.webkitGetAsEntry === "function") {
          const entry = item.webkitGetAsEntry() as unknown as ScanEntry | null;
          if (entry) {
            if (entry.isDirectory) {
              detectedFoldersList.push(entry.name);
            }
            promises.push(scanEntry(entry, []));
            continue;
          }
        }
        const file = item.getAsFile();
        if (file) {
          promises.push(Promise.resolve([{ file, folderPath: [] }]));
        }
      }
      if (promises.length > 0) {
        const res = await Promise.all(promises);
        scanned.push(...res.flat());
      }
    }

    if (!scanned.length && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const f = e.dataTransfer.files[i];
        if (f) scanned.push({ file: f, folderPath: [] });
      }
    }

    if (!scanned.length) {
      // v9.4: nada de ARQUIVO no drop — mas pode ser uma IMAGEM ARRASTADA de
      // outra página (Google Imagens etc.): o navegador entrega a URL.
      const uri =
        e.dataTransfer.getData("text/uri-list") ||
        e.dataTransfer.getData("text/x-moz-url") ||
        e.dataTransfer.getData("text/plain");
      const url = uri.split("\n")[0].trim();
      if (/^https?:\/\//i.test(url)) {
        const tid = toast.loading(t("mp.importingUrl"));
        const ok = await importImageFromUrl(url);
        if (ok) {
          toast.success(t("mp.urlImported"), { id: tid, description: t("mp.urlImportedDesc") });
        } else {
          toast.error(t("mp.urlFailed"), { id: tid, description: t("mp.urlFailedDesc") });
        }
      } else if (url) {
        toast.info(t("mp.urlNotImage"));
      }
      return;
    }

    const folderCache = new Map<string, string>();
    const getTargetFolderId = (pathArr: string[]): string | null => {
      if (!pathArr.length) return currentFolderId;
      let parentId = currentFolderId;
      let acc = "";
      for (const seg of pathArr) {
        acc = acc ? `${acc}/${seg}` : seg;
        if (folderCache.has(acc)) {
          parentId = folderCache.get(acc)!;
        } else {
          const existing = useProject.getState().folders.find((f) => f.name === seg && (f.parentId ?? null) === parentId);
          if (existing) {
            parentId = existing.id;
            folderCache.set(acc, existing.id);
          } else {
            const created = useProject.getState().createFolder(seg, parentId);
            parentId = created.id;
            folderCache.set(acc, created.id);
          }
        }
      }
      return parentId;
    };

    const byFolder = new Map<string | null, File[]>();
    for (const item of scanned) {
      const fid = getTargetFolderId(item.folderPath);
      if (!byFolder.has(fid)) byFolder.set(fid, []);
      byFolder.get(fid)!.push(item.file);
    }

    for (const [fid, files] of byFolder) {
      await handleFiles(files, fid);
    }

    if (detectedFoldersList.length > 0) {
      toast.success(`Pasta(s) "${detectedFoldersList.join(", ")}" importada(s) com sucesso!`);
      const firstId = folderCache.get(detectedFoldersList[0]);
      if (firstId) setCurrentFolderId(firstId);
    }
  }

  /** v9.4: importa uma imagem de URL (drop do Google Imagens / outra aba).
   *  Baixa direto; se o host bloquear CORS, tenta o proxy /api/img-proxy
   *  (deploy web). Sem proxy (dev/desktop offline) falha com aviso honesto. */
  async function importImageFromUrl(url: string): Promise<boolean> {
    try {
      let blob: Blob | null = null;
      // 1) download direto (a maioria dos hosts de imagem permite)
      try {
        const r = await fetch(url, { mode: "cors" });
        if (r.ok && (r.headers.get("content-type") ?? "").startsWith("image/")) {
          blob = await r.blob();
        }
      } catch {
        /* CORS bloqueado — cai pro proxy */
      }
      // 2) proxy do deploy (só existe no host público)
      if (!blob) {
        const origin = typeof location !== "undefined" ? location.origin : "";
        const isLocalHost = /^(http:\/\/localhost|http:\/\/127\.0\.0\.1|file:)/i.test(origin);
        if (origin && !isLocalHost) {
          try {
            const r2 = await fetch(`${origin}/api/img-proxy?u=${encodeURIComponent(url)}`);
            if (r2.ok && (r2.headers.get("content-type") ?? "").startsWith("image/")) {
              blob = await r2.blob();
            }
          } catch {
            /* proxy também não deu */
          }
        }
      }
      if (!blob || !blob.type.startsWith("image/")) return false;
      const rawName = decodeURIComponent(url.split("/").pop()?.split("?")[0] ?? "");
      const hasExt = /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(rawName);
      const ext = hasExt ? "" : `.${(blob.type.split("/")[1] || "png").replace("jpeg", "jpg")}`;
      const name = `${(rawName || "imagem").slice(0, 60)}${ext}`;
      const meta = await registry.importFile(blob, name);
      useProject.getState().addMedia({ ...meta, source: "stock", stockUrl: url, license: "unknown", licenseLabel: "unknown" });
      return true;
    } catch {
      return false;
    }
  }

  function handlePanelDragEnter(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current++;
    if (e.dataTransfer.types.includes("Files") || e.dataTransfer.types.includes("text/uri-list")) {
      setIsDraggingOver(true);
    }
  }

  function handlePanelDragLeave(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current--;
    if (dragCounter.current <= 0) {
      setIsDraggingOver(false);
      setDetectedFolder(null);
      dragCounter.current = 0;
    }
  }

  function handlePanelDragOver(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
  }

  function handleCreateFolder() {
    const name = newFolderName.trim();
    if (!name) return;
    createFolder(name, currentFolderId);
    setNewFolderName("");
    setNewFolderOpen(false);
  }

  function handleRenameFolder(id: string) {
    const name = renamingFolderName.trim();
    if (!name) return;
    renameFolder(id, name);
    setRenamingFolderId(null);
    setRenamingFolderName("");
  }

  const currentMedia = useMemo(() => {
    let list = media.filter((m) => (m.folderId ?? null) === currentFolderId);
    if (kindFilter !== "all") list = list.filter((m) => m.kind === kindFilter);
    return list;
  }, [media, currentFolderId, kindFilter]);

  const job = useSubtitleJob();

  return (
    <div className="gc-media-panel @container flex h-full w-full min-w-0 flex-col overflow-hidden bg-[#0c1017]">
      <Tabs value={activeTab} onValueChange={setActiveTab} className="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-0">
        <div className="shrink-0 border-b border-[#1c2430] px-1.5 pt-1.5">
          <TabsList className="grid h-9 w-full grid-cols-5 bg-[#151b26] p-0.5 [@media(pointer:coarse)]:h-11">
            <TabsTrigger value="media" aria-label={t("mp.media")} className="h-7 gap-1 px-1 text-[10px] truncate text-zinc-400 data-[state=active]:bg-[#232d3d] data-[state=active]:text-zinc-100 font-medium" title={t("mp.media")}>
              <Film className="h-3 w-3 shrink-0" /> <span className="truncate @max-[340px]:hidden">{t("mp.media")}</span>
            </TabsTrigger>
            <TabsTrigger value="effects" aria-label={t("mp.effects")} className="h-7 gap-1 px-1 text-[10px] truncate text-zinc-400 data-[state=active]:bg-[#232d3d] data-[state=active]:text-emerald-300 font-medium" title={t("mp.effects")}>
              <Sparkles className="h-3 w-3 shrink-0 text-emerald-400" /> <span className="truncate @max-[340px]:hidden">{t("mp.effects")}</span>
            </TabsTrigger>
            <TabsTrigger value="animations" aria-label={t("mp.animations")} className="h-7 gap-1 px-1 text-[10px] truncate text-zinc-400 data-[state=active]:bg-[#232d3d] data-[state=active]:text-[var(--gc-accent-text)] font-medium" title={t("mp.animations")}>
              <Wand2 className="h-3 w-3 shrink-0 text-[var(--gc-accent)]" /> <span className="truncate @max-[340px]:hidden">Animar</span>
            </TabsTrigger>
            <TabsTrigger value="text" aria-label={t("mp.text")} className="h-7 gap-1 px-1 text-[10px] truncate text-zinc-400 data-[state=active]:bg-[#232d3d] data-[state=active]:text-zinc-100 font-medium" title={t("mp.text")}>
              <Type className="h-3 w-3 shrink-0" /> <span className="truncate @max-[340px]:hidden">{t("mp.text")}</span>
            </TabsTrigger>
            <TabsTrigger value="stock" aria-label={t("mp.search")} className="h-7 gap-1 px-1 text-[10px] truncate text-zinc-400 data-[state=active]:bg-[#232d3d] data-[state=active]:text-zinc-100 font-medium" title={t("mp.search")}>
              <Search className="h-3 w-3 shrink-0" /> <span className="truncate @max-[340px]:hidden">{t("mp.search")}</span>
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ---------- MÍDIA ---------- */}
        <TabsContent
          value="media"
          className="relative min-h-0 w-full min-w-0 flex-1 overflow-hidden pt-0"
          onDragEnter={handlePanelDragEnter}
          onDragLeave={handlePanelDragLeave}
          onDragOver={handlePanelDragOver}
          onDrop={handlePanelDrop}
        >
          {/* Overlay de Dropzone */}
          {isDraggingOver && (
            <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#090d14]/95 p-6 backdrop-blur-sm border-2 border-dashed border-[var(--gc-accent)] rounded-lg text-center animate-in fade-in zoom-in-95 pointer-events-none">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--gc-accent-10)] text-[var(--gc-accent)] shadow-[0_0_24px_var(--gc-accent-30)] mb-3 animate-bounce">
                {detectedFolder ? <FolderOpen className="h-8 w-8 text-[var(--gc-accent)]" /> : <Upload className="h-8 w-8 text-[var(--gc-accent)]" />}
              </div>
              <h3 className="text-sm font-semibold text-zinc-100">
                {detectedFolder ? `Solte para importar a pasta "${detectedFolder}"!` : "Solte seus arquivos ou pastas aqui!"}
              </h3>
              <p className="mt-1 text-xs text-zinc-400 max-w-[260px] leading-relaxed">
                {detectedFolder
                  ? "As pastas serão criadas e todo o conteúdo será organizado automaticamente dentro do projeto."
                  : "Arquivos e pastas serão importados e organizados automaticamente na mídia."}
              </p>
              <div className="mt-3 flex items-center gap-1.5 rounded-full border border-[var(--gc-accent-30)] bg-[var(--gc-accent-10)] px-3 py-1 text-[11px] font-medium text-[var(--gc-accent)]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Importação inteligente com pastas</span>
              </div>
            </div>
          )}

          <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
            {/* botões de importação e gravação */}
            <div className="grid shrink-0 grid-cols-[1.25fr_1fr_1fr] gap-1.5 p-2.5 [&>button]:min-w-0">
              <button
                onClick={() => fileRef.current?.click()}
                className="flex w-full flex-col items-center gap-1 rounded-lg border border-dashed border-[#2a3546] bg-[#0e1320] px-3 py-3 text-zinc-500 transition hover:border-[var(--gc-accent-60)] hover:text-[var(--gc-accent)]"
              >
                {importing > 0 ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
                <span className="text-xs font-medium">{t("mp.importFiles")}</span>
                <span className="text-[10px] text-zinc-600">{t("mp.clickOrDrag")}</span>
              </button>
              <button
                onClick={() => folderRef.current?.click()}
                title={t("mp.importFolderHint")}
                className="flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[#2a3546] bg-[#0e1320] px-1 py-3 text-zinc-500 transition hover:border-[var(--gc-accent-60)] hover:text-[var(--gc-accent)]"
              >
                <FolderOpen className="h-5 w-5 shrink-0" />
                <span className="line-clamp-2 break-words px-0.5 text-[10px] font-medium leading-tight text-center">{t("mp.importFolder")}</span>
              </button>
              <button
                onClick={() => setRecordOpen(true)}
                title={t("mp.recordHint")}
                className="flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[#2a3546] bg-[#0e1320] px-1 py-3 text-zinc-500 transition hover:border-red-400/60 hover:text-red-400"
              >
                <Mic className="h-5 w-5 shrink-0" />
                <span className="line-clamp-2 break-words px-0.5 text-[10px] font-medium leading-tight text-center">{t("mp.recordVoice")}</span>
              </button>
            </div>

            <input
              ref={fileRef}
              type="file"
              aria-label={t("mp.importFiles")}
              multiple
              accept="video/*,audio/*,image/*,.mp4,.webm,.mov,.mkv,.m4v,.avi,.wmv,.flv,.ts,.mts,.m2ts,.vob,.ogv,.3gp,.3g2,.mpg,.mpeg,.mpe,.mpv,.m2v,.mxf,.rm,.rmvb,.asf,.f4v,.divx,.xvid,.y4m,.nut,.png,.jpg,.jpeg,.jfif,.jpe,.jif,.jfi,.webp,.gif,.avif,.bmp,.dib,.svg,.svgz,.ico,.tiff,.tif,.heic,.heif,.raw,.cr2,.nef,.arw,.dng,.psd,.ai,.eps,.hdr,.mp3,.wav,.ogg,.oga,.m4a,.aac,.flac,.opus,.wma,.aiff,.aif,.aifc,.alac,.caf,.mka,.ac3,.dts,.amr,.mid,.midi,.srt,.vtt,.txt,.ass,.ssa,*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <input
              ref={folderRef}
              type="file"
              aria-label={t("mp.importFolder")}
              // @ts-expect-error webkitdirectory é padrão em navegadores modernos
              webkitdirectory=""
              directory=""
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void handleFolderUpload(e.target.files);
                e.target.value = "";
              }}
            />

            {/* Barra de ferramentas: filtros por tipo e nova pasta */}
            <div className="flex shrink-0 items-center justify-between gap-1 border-b border-[#1c2430] px-2.5 pb-2">
              <div className="flex items-center gap-0.5 rounded-md bg-[#151b26] p-0.5">
                {KIND_FILTERS.map((kf) => (
                  <button
                    key={kf.id}
                    onClick={() => setKindFilter(kf.id)}
                    aria-pressed={kindFilter === kf.id}
                    className={`min-h-[32px] rounded px-1.5 py-0.5 text-[10px] transition [@media(pointer:coarse)]:min-h-[40px] [@media(pointer:coarse)]:px-2 ${
                      kindFilter === kf.id
                        ? "bg-[#232d3d] font-semibold text-zinc-100"
                        : "text-zinc-500 hover:text-zinc-300"
                    }`}
                  >
                    {t(kf.key)}
                  </button>
                ))}
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => setNewFolderOpen(true)}
                title={t("mp.newFolder")}
                aria-label={t("mp.newFolder")}
                className="h-8 shrink-0 gap-1 px-1.5 text-[10px] text-zinc-400 hover:text-[var(--gc-accent)]"
              >
                <FolderPlus className="h-3.5 w-3.5" /> <span className="@max-[320px]:hidden">{t("mp.newFolder")}</span>
              </Button>
            </div>

            {/* Navegação de Pastas (Breadcrumbs) */}
            {currentFolder && (
              <div className="flex shrink-0 items-center gap-1 border-b border-[#1c2430] bg-[#10151f] px-2.5 py-1 text-xs">
                <button
                  onClick={() => setCurrentFolderId(currentFolder.parentId ?? null)}
                  className="flex items-center gap-1 text-[11px] text-zinc-400 transition hover:text-zinc-200"
                  title={t("mp.back")}
                  aria-label={t("mp.back")}
                >
                  <ArrowLeft className="h-3 w-3" />
                </button>
                <span className="text-[11px] text-zinc-500">/</span>
                <span className="truncate text-[11px] font-semibold text-zinc-200">
                  {currentFolder.name}
                </span>
              </div>
            )}

            {/* Grid de Mídias e Pastas */}
            <ScrollArea className="min-h-0 flex-1 p-2.5">
              {/* Pastas */}
              {folders
                .filter((f) => (f.parentId ?? null) === currentFolderId)
                .map((folder) => {
                  const directMediaCount = media.filter((m) => m.folderId === folder.id).length;
                  const directSubCount = folders.filter((f) => f.parentId === folder.id).length;
                  const totalCount = directMediaCount + directSubCount;

                  return (
                    <div
                      key={folder.id}
                      onDoubleClick={() => setCurrentFolderId(folder.id)}
                      className="group mb-1.5 flex items-center justify-between rounded-lg border border-[#1e2633] bg-[#121722] p-2 transition hover:border-[#2f3b4f] hover:bg-[#161c2a]"
                    >
                      {renamingFolderId === folder.id ? (
                        <div className="flex flex-1 items-center gap-1">
                          <Input
                            value={renamingFolderName}
                            onChange={(e) => setRenamingFolderName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleRenameFolder(folder.id);
                              if (e.key === "Escape") setRenamingFolderId(null);
                            }}
                            autoFocus
                            aria-label={t("mp.renameFolder")}
                            className="h-6 text-xs"
                          />
                          <button type="button" onClick={() => handleRenameFolder(folder.id)} className="text-emerald-400" aria-label={t("a11y.confirmRename")} title={t("a11y.confirmRename")}>
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" onClick={() => setRenamingFolderId(null)} className="text-zinc-500" aria-label={t("misc.cancel")} title={t("misc.cancel")}>
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            onClick={() => setCurrentFolderId(folder.id)}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <Folder className="h-4 w-4 shrink-0 text-amber-400" />
                            <span className="truncate text-xs font-medium text-zinc-200">
                              {folder.name}
                            </span>
                            <span className="ml-auto mr-2 shrink-0 rounded bg-[#1c2433] px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 group-hover:text-zinc-200">
                              {totalCount} {totalCount === 1 ? "item" : "itens"}
                            </span>
                          </button>
                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
                            <button
                              onClick={() => {
                                setRenamingFolderId(folder.id);
                                setRenamingFolderName(folder.name);
                              }}
                              className="text-zinc-400 hover:text-zinc-200"
                              title={t("home.rename")}
                              aria-label={`${t("home.rename")}: ${folder.name}`}
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              onClick={() => setConfirmDeleteFolder(folder)}
                              className="text-zinc-400 hover:text-red-400"
                              title={t("misc.delete")}
                              aria-label={`${t("misc.delete")}: ${folder.name}`}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}

              {/* Arquivos de Mídia */}
              <div className="grid grid-cols-2 gap-2">
                {currentMedia.map((m) => (
                  <div
                    key={m.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(MEDIA_DND_TYPE, m.id);
                      e.dataTransfer.setData("text/plain", m.id);
                      gcDrag.begin(m.id);
                    }}
                    onDragEnd={() => gcDrag.end()}
                    onClick={() => setSelMedia(m.id)}
                    className={`group relative flex flex-col overflow-hidden rounded-lg border bg-[#121722] transition ${
                      selMedia === m.id
                        ? "border-[var(--gc-accent)] shadow-[0_0_12px_var(--gc-accent-20)]"
                        : "border-[#1e2633] hover:border-[#2f3b4f]"
                    }`}
                  >
                    {/* Miniatura */}
                    <div className="relative aspect-video w-full bg-[#0a0d14]">
                      {m.thumbnail ? (
                        <img src={m.thumbnail} alt={m.name} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-zinc-600">
                          {m.kind === "video" ? (
                            <Film className="h-6 w-6" />
                          ) : m.kind === "audio" ? (
                            <Music2 className="h-6 w-6 text-emerald-400" />
                          ) : (
                            <ImageIcon className="h-6 w-6 text-sky-400" />
                          )}
                        </div>
                      )}
                      {m.duration > 0 && (
                        <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 py-0.5 font-mono text-[9px] text-zinc-300">
                          {fmtDur(m.duration)}
                        </span>
                      )}

                      {/* Botão de Estrela / Favorito */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite({
                            id: m.id,
                            title: m.name,
                            kind: m.kind,
                            thumb: m.thumbnail,
                            duration: m.duration,
                            provider: m.source === "stock" ? "Stock" : "Local / Importado",
                          });
                        }}
                        className={`absolute top-1 left-1 z-20 flex h-6 w-6 items-center justify-center rounded-md border transition ${
                          isFavorite(m.id)
                            ? "border-amber-400 bg-amber-400/90 text-black shadow-md scale-105"
                            : "border-black/50 bg-black/60 text-zinc-400 hover:border-amber-400 hover:text-amber-300 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                        }`}
                        title={isFavorite(m.id) ? t("a11y.unfavorite") : t("a11y.favoriteSave")}
                        aria-label={isFavorite(m.id) ? t("a11y.unfavorite") : t("a11y.favorite")}
                        aria-pressed={isFavorite(m.id)}
                      >
                        <Star className={`h-3.5 w-3.5 ${isFavorite(m.id) ? "fill-black text-black" : ""}`} />
                      </button>

                      {/* Botão de Prévia Rápida */}
                      {(m.kind === "video" || m.kind === "audio") && (
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            let playUrl = await registry.ensureUrl(m.id);
                            if (!playUrl && m.stockUrl) {
                              playUrl = m.stockUrl;
                            }
                            if (!playUrl && m.id.startsWith("fav-")) {
                              const rawFavId = m.id.replace(/^fav-/, "");
                              const fav = useFavorites.getState().items.find((f) => f.id === rawFavId || f.id === m.id);
                              if (fav?.url) {
                                playUrl = fav.url;
                              } else if (fav?.id) {
                                playUrl = await registry.ensureUrl(fav.id);
                              }
                            }
                            if (playUrl) {
                              const isIa =
                                playUrl.startsWith("ia:") ||
                                playUrl.includes("archive.org/details/");
                              openLibPlayer({
                                id: m.id,
                                title: m.name,
                                url: playUrl,
                                kind: m.kind as "video" | "audio",
                                thumb: m.thumbnail,
                                duration: m.duration,
                                isIa,
                              });
                            }
                          }}
                          className="absolute bottom-1 left-1 z-20 flex h-6 w-6 items-center justify-center rounded-md border border-black/50 bg-black/75 text-zinc-300 shadow transition hover:bg-[var(--gc-accent)] hover:text-black opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                          title={t("a11y.preview")}
                          aria-label={`${t("a11y.preview")}: ${m.name}`}
                        >
                          <PlayIcon className="h-3 w-3 fill-current ml-0.5" />
                        </button>
                      )}

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleAddMediaToTimeline(m);
                        }}
                        className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                        title={t("mp.addToTimeline")}
                        aria-label={`${t("mp.addToTimeline")}: ${m.name}`}
                      >
                        <PlusCircle className="h-7 w-7 text-white drop-shadow-md" />
                      </button>
                    </div>

                    {/* Detalhes */}
                    <div className="flex items-center justify-between p-1.5">
                      <span className="truncate text-[10px] font-medium text-zinc-300" title={m.name}>
                        {m.name}
                      </span>
                      <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
                        {/* v9.4: ✂ — abre o diálogo de corte (TrimDialog), com
                            as últimas subpartes salvas dessa mídia já prontas */}
                        {(m.kind === "video" || m.kind === "audio") && m.source !== "stock" && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openTrimDialog({ mediaId: m.id });
                            }}
                            className="text-zinc-500 transition hover:text-[var(--gc-accent)]"
                            title={t("mp.partsBtn")}
                            aria-label={`${t("mp.partsBtn")}: ${m.name}`}
                          >
                            <Scissors className="h-3 w-3" />
                          </button>
                        )}
                        {m.kind === "video" && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setConvertMediaList([m]);
                              setConvertDialogOpen(true);
                            }}
                            className="text-zinc-500 transition hover:text-[var(--gc-accent)]"
                            title={t("a11y.convertVideo")}
                            aria-label={`${t("a11y.convertVideo")}: ${m.name}`}
                          >
                            <Sparkles className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            askRemove(m);
                          }}
                          className="text-zinc-500 transition hover:text-red-400"
                          title={t("a11y.remove")}
                          aria-label={`${t("a11y.remove")}: ${m.name}`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {!currentMedia.length && !folders.filter((f) => (f.parentId ?? null) === currentFolderId).length && (
                <div className="flex flex-col items-center justify-center p-8 text-center text-zinc-600">
                  <Film className="h-8 w-8 mb-2 opacity-50" />
                  <p className="text-xs">{t("mp.noFiles")}</p>
                  <p className="text-[10px] text-zinc-600 mt-1">Arraste seus vídeos e fotos aqui</p>
                </div>
              )}
            </ScrollArea>
          </div>
        </TabsContent>

        {/* ---------- EFEITOS ---------- */}
        <TabsContent value="effects" className="min-h-0 flex-1 overflow-hidden pt-0">
          <div className="flex h-full min-h-0 flex-col">
            {/* chips de categoria */}
            <div className="flex shrink-0 flex-wrap gap-1 border-b border-[#1c2430] px-2.5 py-1.5">
              {EFFECT_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setFxCategory(c.id)}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                    fxCategory === c.id
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/50"
                      : "border border-[#232d3d] bg-[#121722] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            {/* grade com PRÉVIA ANIMADA (v9.2 — mesmo quadradinho vivo do inspetor) */}
            <ScrollArea className="min-h-0 flex-1 p-2.5">
              <div className="grid grid-cols-2 gap-2">
                {EFFECT_CATALOG.filter((e) => fxCategory === "all" || e.category === fxCategory).map((eff) => (
                  <button
                    key={eff.type}
                    onClick={() => applyEffectToSelection(eff)}
                    className="flex items-start gap-2 rounded-lg border border-[#1e2633] bg-[#121722] p-2 text-left transition hover:border-emerald-400/50 hover:bg-[#161c2a]"
                    title={eff.description}
                  >
                    <FxTile kind="effect" type={eff.type} size="lg" className="mt-0.5 shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-[11px] font-semibold leading-tight text-zinc-200">{eff.name}</span>
                      <span className="mt-0.5 block text-[9px] leading-snug text-zinc-500 line-clamp-2">{eff.description}</span>
                    </span>
                  </button>
                ))}
              </div>
            </ScrollArea>
          </div>
        </TabsContent>

        {/* ---------- ANIMAÇÕES ---------- */}
        <TabsContent value="animations" className="min-h-0 flex-1 overflow-hidden pt-0">
          <ScrollArea className="h-full p-2.5">
            <div className="space-y-3">
              <div>
                <span className="text-[11px] font-bold text-zinc-400 mb-1.5 block">Entrada (In):</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {ANIMATIONS_IN.map((anim) => (
                    <button
                      key={anim.type}
                      onClick={() => applyAnimationToSelection(anim.type, "in")}
                      className="flex items-center gap-2 rounded border border-[#1e2633] bg-[#121722] p-1.5 text-left text-[11px] text-zinc-300 transition hover:border-[var(--gc-accent-50)] hover:bg-[#161c2a]"
                    >
                      <FxTile kind="animIn" type={anim.type} size="md" className="shrink-0" />
                      <span className="truncate @max-[340px]:hidden">{anim.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-[11px] font-bold text-zinc-400 mb-1.5 block">Loop / Ritmo:</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {ANIMATIONS_COMBO.map((anim) => (
                    <button
                      key={anim.type}
                      onClick={() => applyAnimationToSelection(anim.type, "combo")}
                      className="flex items-center gap-2 rounded border border-[#1e2633] bg-[#121722] p-1.5 text-left text-[11px] text-zinc-300 transition hover:border-[var(--gc-accent-50)] hover:bg-[#161c2a]"
                    >
                      <FxTile kind="animCombo" type={anim.type} size="md" className="shrink-0" />
                      <span className="truncate @max-[340px]:hidden">{anim.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-[11px] font-bold text-zinc-400 mb-1.5 block">Saída (Out):</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {ANIMATIONS_OUT.map((anim) => (
                    <button
                      key={anim.type}
                      onClick={() => applyAnimationToSelection(anim.type, "out")}
                      className="flex items-center gap-2 rounded border border-[#1e2633] bg-[#121722] p-1.5 text-left text-[11px] text-zinc-300 transition hover:border-[var(--gc-accent-50)] hover:bg-[#161c2a]"
                    >
                      <FxTile kind="animOut" type={anim.type} size="md" className="shrink-0" />
                      <span className="truncate @max-[340px]:hidden">{anim.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </ScrollArea>
        </TabsContent>

        {/* ---------- TEXTO & LEGENDAS ---------- */}
        <TabsContent value="text" className="min-h-0 flex-1 overflow-hidden pt-0">
          <div className="flex h-full flex-col p-2.5">
            {/* Botão de Legendas Automáticas com IA */}
            <button
              onClick={() => job.setOpen(true)}
              className="mb-3 flex w-full items-center justify-between rounded-xl border border-[var(--gc-accent-40)] bg-gradient-to-r from-[var(--gc-accent-10)] to-transparent p-3 text-left transition hover:border-[var(--gc-accent)] hover:shadow-[0_0_16px_var(--gc-accent-20)]"
            >
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--gc-accent)] text-black font-bold">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-xs font-bold text-zinc-100">{t("sub.title")}</span>
                  <span className="block text-[10px] text-zinc-400">{t("mp.subsCardDesc")}</span>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-[var(--gc-accent)]" />
            </button>

            {/* Adicionar Texto Manual */}
            <Button
              onClick={() => addTextClip(t("ed.textDefault"))}
              className="w-full gap-2 bg-[#1c2430] hover:bg-[#283446] text-zinc-200 text-xs font-semibold mb-3"
            >
              <Plus className="h-3.5 w-3.5" /> {t("mp.addText")}
            </Button>

            {/* Importar legendas/texto de arquivo (.srt/.vtt/.txt) */}
            <label className="mb-3 block">
              <input
                type="file"
                aria-label={t("mp.importText")}
                accept=".srt,.vtt,.txt,.ass,.ssa"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files) void handleFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <span className="flex h-8 w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-[#232d3d] bg-[#10151d] text-xs font-semibold text-zinc-200 transition hover:bg-[#141a24]">
                <FileText className="h-3.5 w-3.5" /> {t("mp.importText")}
              </span>
            </label>

            <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider mb-2 block">
              {t("mp.textPresets")}
            </span>

            <ScrollArea className="min-h-0 flex-1">
              <div className="grid grid-cols-2 gap-2">
                {CAPTION_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      const st = useProject.getState();
                      const track = st.tracks.find((t) => t.kind === "text") ?? st.tracks[0];
                      const pb = usePlayback.getState().playhead;
                      const base = defaultTextProps();
                      st.addClip(
                        makeClip({
                          kind: "text",
                          trackId: track.id,
                          start: pb,
                          duration: 3,
                          inPoint: 0,
                          outPoint: 3,
                          text: {
                            ...base,
                            ...p.props,
                            content: p.name,
                          },
                        })
                      );
                      toast.success(t("mp.textPresetAdded", { name: p.name }));
                    }}
                    className="flex flex-col items-center gap-1.5 rounded-lg border border-[#1e2633] bg-[#121722] p-2 transition hover:border-[var(--gc-accent)] hover:bg-[#161c2a]"
                  >
                    <PresetPreview tp={p.props} height={30} />
                    <span className="w-full truncate text-center text-[9px] font-medium text-zinc-400">
                      {p.name}
                    </span>
                  </button>
                ))}
              </div>
            </ScrollArea>
          </div>
        </TabsContent>

        {/* ---------- BUSCA STOCK ---------- */}
        <TabsContent value="stock" className="min-h-0 flex-1 overflow-hidden pt-0">
          <StockSearch />
        </TabsContent>
      </Tabs>

      {/* Barra do Player da Biblioteca / Busca */}
      <LibraryPlayerBar />

      {/* Diálogos */}
      <SubtitleDialog />
      <RecordDialog open={recordOpen} onOpenChange={setRecordOpen} />

      {/* Diálogo Criar Pasta */}
      <Dialog open={newFolderOpen} onOpenChange={setNewFolderOpen}>
        <DialogContent className="max-w-xs border-[#232d3d] bg-[#121722] text-zinc-200">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">{t("mp.newFolder")}</DialogTitle>
            <DialogDescription className="sr-only">{t("a11y.newFolderDesc")}</DialogDescription>
          </DialogHeader>
          <Input
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleCreateFolder()}
            placeholder={t("a11y.folderNamePh")}
            aria-label={t("mp.folderName")}
            className="my-2 h-8 text-xs"
            autoFocus
          />
          <DialogFooter className="gap-1">
            <Button variant="ghost" size="sm" onClick={() => setNewFolderOpen(false)} className="text-xs">
              Cancelar
            </Button>
            <Button size="sm" onClick={handleCreateFolder} className="bg-[var(--gc-accent)] text-black text-xs font-semibold">
              Criar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo Confirmar Exclusão de Mídia */}
      <AlertDialog open={!!confirmRemove} onOpenChange={(v) => !v && setConfirmRemove(null)}>
        <AlertDialogContent className="max-w-xs border-[#232d3d] bg-[#121722] text-zinc-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm font-semibold">{t("mp.removeMedia")}</AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-zinc-400">
              Esta mídia está sendo usada na linha do tempo. Deseja realmente removê-la?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-1">
            <AlertDialogCancel className="text-xs">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmRemove && removeMedia(confirmRemove.id)}
              className="bg-red-500 text-white text-xs font-semibold hover:bg-red-600"
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Diálogo Confirmar Exclusão de Pasta */}
      <AlertDialog open={!!confirmDeleteFolder} onOpenChange={(v) => !v && setConfirmDeleteFolder(null)}>
        <AlertDialogContent className="max-w-xs border-[#232d3d] bg-[#121722] text-zinc-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm font-semibold">Excluir Pasta</AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-zinc-400">
              Deseja excluir a pasta &quot;{confirmDeleteFolder?.name}&quot;? As mídias dentro dela serão movidas para a raiz.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-1">
            <AlertDialogCancel className="text-xs">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmDeleteFolder && deleteFolder(confirmDeleteFolder.id)}
              className="bg-red-500 text-white text-xs font-semibold hover:bg-red-600"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Diálogo Converter Formato de Mídia */}
      <ConvertMediaDialog
        open={convertDialogOpen}
        onOpenChange={setConvertDialogOpen}
        mediaList={convertMediaList}
      />
    </div>
  );
}
