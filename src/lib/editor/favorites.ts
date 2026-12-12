// GalaxyCut — Sistema Global de Favoritos (Persistente entre Projetos/Edições)
// Permite favoritar qualquer mídia (da busca ou importada) com estrelas.
// Os favoritos aparecem automaticamente na pasta "⭐ Favoritos" com subpastas organizadas.
"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { MediaMeta } from "./types";
import { useProject } from "./store";
import { toast } from "sonner";
import { t as tr, useLang } from "./i18n";

/** B-06: nomes da pasta de favoritos por idioma (busca aceita todos) */
const FAV_ROOT_NAMES = ["⭐ Favoritos", "⭐ Favorites", "⭐ Favoritos"];
const FAV_SUB_NAMES: Record<string, Record<FavoriteKind, string>> = {
  pt: { video: "🎬 Vídeos Favoritos", music: "🎵 Músicas Favoritas", sfx: "⚡ Efeitos Sonoros Favoritos", image: "🖼️ Fotos & Imagens Favoritas", sticker: "🎨 Figurinhas Favoritas" },
  en: { video: "🎬 Favorite Videos", music: "🎵 Favorite Music", sfx: "⚡ Favorite Sound Effects", image: "🖼️ Favorite Photos & Images", sticker: "🎨 Favorite Stickers" },
  es: { video: "🎬 Videos Favoritos", music: "🎵 Músicas Favoritas", sfx: "⚡ Efectos de Sonido Favoritos", image: "🖼️ Fotos e Imágenes Favoritas", sticker: "🎨 Pegatinas Favoritas" },
};
function favRootName(): string {
  return tr("fav.folder");
}
function isFavRoot(f: { name: string; parentId?: string | null }): boolean {
  return !f.parentId && FAV_ROOT_NAMES.includes(f.name);
}

export type FavoriteKind = "video" | "music" | "sfx" | "image" | "sticker";

export interface FavoriteItem {
  id: string;
  title: string;
  kind: FavoriteKind;
  url: string;
  thumb?: string;
  duration?: number;
  provider?: string;
  license?: string;
  creator?: string;
  isStock?: boolean;
  createdAt: number;
}

interface FavoritesState {
  items: FavoriteItem[];
  enabled: boolean;
  toggleFavorite: (
    item: {
      id: string;
      title: string;
      url?: string;
      kind?: string;
      thumb?: string;
      duration?: number;
      provider?: string;
      license?: string;
      creator?: string;
    },
    forcedKind?: FavoriteKind
  ) => boolean;
  isFavorite: (id: string) => boolean;
  removeFavorite: (id: string) => void;
  clearFavorites: () => void;
  setEnabled: (enabled: boolean) => void;
  syncToProjectFolders: () => void;
}

function normalizeKind(kind?: string, isAudio?: boolean): FavoriteKind {
  if (!kind) return isAudio ? "music" : "video";
  const k = kind.toLowerCase();
  if (k === "sfx" || k.includes("sound effect") || k.includes("efeito")) return "sfx";
  if (k === "music" || k === "audio" || k.includes("música") || k.includes("shorts")) return "music";
  if (k === "image" || k === "photo" || k.includes("imagem") || k.includes("foto")) return "image";
  if (k === "sticker" || k.includes("figurinhas") || k.includes("emoji")) return "sticker";
  return "video";
}

/**
 * M-04: tirar dos favoritos não apaga mídia em uso nem deixa clipe órfão —
 * mídia com clipe na timeline fica (sai da pasta de favoritos); sem uso,
 * sai do projeto COM histórico (Ctrl+Z traz de volta).
 */
function removeFavoriteFromProject(id: string) {
  const rawId = id.replace(/^fav-/, "");
  const pState = useProject.getState();
  const targetIds = new Set([id, `fav-${id}`, rawId]);
  const favMedia = pState.media.filter((m) => targetIds.has(m.id) && m.id.startsWith("fav-"));
  if (!favMedia.length) return;
  const usedIds = new Set(pState.clips.map((c) => c.mediaId));
  pState.pushHistory();
  useProject.setState({
    media: pState.media
      .filter((m) => !(targetIds.has(m.id) && m.id.startsWith("fav-") && !usedIds.has(m.id)))
      .map((m) => (targetIds.has(m.id) && usedIds.has(m.id) ? { ...m, folderId: null } : m)),
  });
}

/** B-06: assinatura do último sync — pasta apagada pelo usuário não renasce
 *  até um favorito novo mudar a assinatura */
let lastSyncSignature = "";

export const useFavorites = create<FavoritesState>()(
  persist(
    (set, get) => ({
      items: [],
      enabled: true,

      toggleFavorite: (raw, forcedKind) => {
        const current = get().items;
        const rawId = raw.id.replace(/^fav-/, "");
        const exists = current.some((x) => x.id === raw.id || x.id === rawId);
        const resolvedKind = forcedKind || normalizeKind(raw.kind);

        if (exists) {
          const next = current.filter((x) => x.id !== raw.id && x.id !== rawId);
          set({ items: next });
          removeFavoriteFromProject(raw.id);

          toast.info(tr("fav.removed"), { description: `"${raw.title}"` });
          return false;
        } else {
          const newItem: FavoriteItem = {
            id: rawId,
            title: raw.title || "Favorito",
            kind: resolvedKind,
            url: raw.url || "",
            thumb: raw.thumb,
            duration: raw.duration,
            provider: raw.provider || "Local / Importado",
            license: raw.license || "unknown", // M-11: sem licença conhecida, selo honesto
            creator: raw.creator,
            isStock: Boolean(raw.provider && raw.provider !== "Local / Importado"),
            createdAt: Date.now(),
          };
          const next = [newItem, ...current];
          set({ items: next });

          // Sincroniza imediatamente na pasta ⭐ Favoritos do projeto
          setTimeout(() => {
            get().syncToProjectFolders();
          }, 50);

          toast.success(tr("fav.added"), { description: tr("fav.addedDesc") });
          return true;
        }
      },

      isFavorite: (id: string) => {
        const rawId = id.replace(/^fav-/, "");
        return get().items.some((x) => x.id === id || x.id === rawId);
      },

      removeFavorite: (id: string) => {
        const rawId = id.replace(/^fav-/, "");
        set((s) => ({ items: s.items.filter((x) => x.id !== id && x.id !== rawId) }));
        removeFavoriteFromProject(id);
      },

      clearFavorites: () => {
        set({ items: [] });
        const pState = useProject.getState();
        const favRoot = pState.folders.find(isFavRoot);
        if (favRoot) {
          pState.deleteFolder(favRoot.id);
        }
        toast.info(tr("fav.cleared"));
      },

      setEnabled: (enabled: boolean) => {
        set({ enabled });
        if (!enabled) {
          const pState = useProject.getState();
          const favRoot = pState.folders.find(isFavRoot);
          if (favRoot) {
            pState.deleteFolder(favRoot.id);
          }
        } else {
          get().syncToProjectFolders();
        }
      },

      syncToProjectFolders: () => {
        const pState = useProject.getState();
        const favRoot = pState.folders.find(isFavRoot);

        if (!get().enabled) {
          if (favRoot) pState.deleteFolder(favRoot.id);
          return;
        }

        const favs = get().items;
        if (!favs.length) {
          if (favRoot) pState.deleteFolder(favRoot.id);
          lastSyncSignature = "";
          return;
        }
        const signature = favs.map((f) => f.id).sort().join(",");
        if (!favRoot && signature === lastSyncSignature) return; // B-06: usuário apagou a pasta
        lastSyncSignature = signature;

        const rootFolders = pState.folders;

        // Cria a pasta raiz "⭐ Favoritos" se não existir
        let currentFavRoot = rootFolders.find(isFavRoot);
        if (!currentFavRoot) {
          currentFavRoot = pState.createFolder(favRootName(), null, { history: false }); // M-04: sync não é edição
        }

        const lang = useLang.getState().lang;
        const subNames = FAV_SUB_NAMES[lang] ?? FAV_SUB_NAMES.pt;

        const subFolderMap = new Map<FavoriteKind, string>();
        for (const [k, name] of Object.entries(subNames) as [FavoriteKind, string][]) {
          const hasItems = favs.some((fav) => fav.kind === k);
          const existingSub = pState.folders.find(
            (f) => f.parentId === currentFavRoot!.id && Object.values(FAV_SUB_NAMES).some((m) => m[k] === f.name),
          );
          if (hasItems) {
            if (!existingSub) {
              const created = pState.createFolder(name, currentFavRoot!.id, { history: false });
              subFolderMap.set(k, created.id);
            } else {
              subFolderMap.set(k, existingSub.id);
            }
          } else if (existingSub) {
            // Se não tem itens desta categoria, exclui a subpasta vazia
            pState.deleteFolder(existingSub.id);
          }
        }

        // Insere as mídias favoritadas nas respectivas subpastas
        const currentMedia = pState.media;
        const newMediaList: MediaMeta[] = [...currentMedia];
        let changed = false;

        for (const fav of favs) {
          const targetFolderId = subFolderMap.get(fav.kind);
          if (!targetFolderId) continue;

          const mediaId = `fav-${fav.id}`;
          const existing = newMediaList.find((m) => m.id === mediaId || m.id === fav.id);

          if (!existing) {
            const meta: MediaMeta = {
              id: mediaId,
              name: fav.title,
              kind:
                fav.kind === "music" || fav.kind === "sfx"
                  ? "audio"
                  : fav.kind === "image" || fav.kind === "sticker"
                  ? "image"
                  : "video",
              // M-11: sem duração/licença conhecidas, nada de inventar —
              // 0 = desconhecida (baixa e mede no uso), licença unknown
              duration: fav.duration || (fav.kind === "image" || fav.kind === "sticker" ? 4.8 : 0),
              width: 0,
              height: 0,
              thumbnail: fav.thumb,
              missing: !fav.url,
              source: fav.isStock ? "stock" : "local",
              stockUrl: fav.url,
              folderId: targetFolderId,
              license: fav.license || "unknown",
              licenseLabel: fav.license || "unknown",
              creator: fav.creator,
            };
            newMediaList.push(meta);
            changed = true;
          } else if (existing.id.startsWith("fav-") && existing.folderId !== targetFolderId) {
            // B-06: sem mutar o objeto do estado — troca por cópia
            const idx = newMediaList.indexOf(existing);
            newMediaList[idx] = { ...existing, folderId: targetFolderId };
            changed = true;
          }
        }

        if (changed) {
          useProject.setState({ media: newMediaList });
        }
      },
    }),
    {
      name: "galaxycut_favorites",
    }
  )
);
