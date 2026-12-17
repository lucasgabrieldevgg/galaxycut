[Português (BR)](README.pt-BR.md)

# GalaxyCut

[![CI](https://github.com/lucsdevgg/galaxycut/actions/workflows/ci.yml/badge.svg)](https://github.com/lucsdevgg/galaxycut/actions/workflows/ci.yml)

<p align="center">
  <img src="docs/banner.png" alt="GalaxyCut — free video editor, right in your browser" width="720" />
</p>

**A free video editor that runs in your browser** (and as a desktop app too). Editing, export and AI inference happen **on your device**; the network is only used for the optional things listed under [Privacy & network](#privacy--network). Pro-style multi-track timeline, automatic karaoke captions with local Whisper, silence detector, voice recording, stock music & SFX search — and **no watermark**.

- Web: **https://galaxycut.vercel.app**
- Releases (Linux AppImage + Windows installer): **https://github.com/lucsdevgg/galaxycut/releases**

## Why you'll like it

- Free, no account, no watermark, no subscription.
- Your media files stay **on your device** — editing and export never upload them. A few optional features do use the network (stock search, first-use AI model downloads, feedback, update checks); see [Privacy & network](#privacy--network) for the full list.
- Automatic captions with **local AI** (Whisper runs on your own machine, in a background worker — you can cancel mid-run). The model weights are downloaded once on first use and cached; your audio is not sent anywhere for transcription.
- **Browser limit:** use an up-to-date **Chrome or Edge** for the web version. Export relies on WebCodecs/MediaRecorder support that other browsers may not provide, so features (especially export) can be unavailable or degraded elsewhere.
- Made for video creators of every kind — game clips, vlogs, tutorials, shorts, or full-length videos (9:16, 1:1 and 16:9, plus 4:5, 4:3, 3:2, 21:9 and more).
- Interface in **English, Portuguese and Spanish**.

## Features

- **Multi-track timeline** — video, audio and text; free dragging, cut at the playhead, trim edges, magnetic snapping, transitions and fades.
- **Multi-project library** — home screen with all your edits: create, rename, duplicate, delete. In the browser, projects autosave (debounced) to local browser storage/IndexedDB. On the desktop app each edit lives in its own folder on disk, with configurable disk autosave (1, 2, 3, 5 or 10 min, or off; 2 min by default) — the saved snapshot includes undo history, so Ctrl+Z can survive a restart.
- **Visual editing, right on the preview** — drag clips around the preview, scale from the corner handles, rotate with the top handle, with magnetic center guides while you move. Every control also works with numbers: steppers that auto-accelerate when held, always in sync with the sliders.
- **Silence detector** — finds the parts where nobody is talking and you choose: delete, silence, hide the scene, or **delete audio only** (video keeps playing, all silent audio is removed). Applies to every clip that uses the file.
- **Extract audio** — pulls a clip's audio out as its own WAV file, reusable anywhere.
- **Karaoke captions** — word-by-word transcription (local Whisper) with **12 caption presets**; the spoken word pops on screen. Runs in multiple languages (Portuguese, English, Spanish, French, German, Italian, Japanese, Korean, Russian and more).
- **Audio enhancement** — one-click studio chain (noise cut + compressor + limiter).
- **Voice recording** — narration straight from the editor, with an OBS-style decibel meter.
- **Stock search** — photos, videos, music and SFX from open banks. Depending on the tab, sources include Openverse (including Freesound audio), Wikimedia Commons, Internet Archive, The Met, Art Institute of Chicago and NASA; Pexels needs your own free key, and curated Jamendo tracks are included for Shorts. Every result shows a **license badge** (free / credit required / non-commercial / unknown) — check it before publishing, credit the author when the badge says so, and treat unknown licenses as possibly copyrighted. Search terms in Portuguese are translated to English by a **built-in PT→EN dictionary only** (word-by-word; unknown words pass through unchanged — there is no general translation service, and other languages are not auto-translated). Plus **emoji stickers** you can drop straight onto the timeline.
- **Pixabay (opt-in, off by default)** — Pixabay photos/videos only join the search after you tick the checkbox, read the warning and confirm. Without your own key it goes through the web deployment's shared server proxy (`/api/pixabay`, key kept server-side in the `PIXABAY_KEY` env var): the shared limit is split **fairly and dynamically** among whoever is searching that minute (90 upstream searches/min global cap, per-person fair share, queue priority for people who haven't searched yet, and repeated searches served from a 24h cache without spending quota). With your own free Pixabay key, searches use only your quota instead — and that's also the way to use Pixabay in the desktop app or a static-only deployment, where the shared proxy doesn't exist. If `PIXABAY_KEY` isn't configured on the server, Pixabay is simply unavailable and the other sources keep working.
- **Share an edit with a link** — the edit's structure (tracks, clips, text, effects) rides compressed inside the URL fragment: no server, no account, and the fragment is never sent to a server. **Media files are not included in the link** — stock items with a public URL can be re-downloaded by the recipient's browser, but local files arrive as missing placeholders, so the recipient needs those files separately. Pick what the link allows: watch-only (locked viewer), edit, or get-a-copy.
- **Trim before the timeline** — scissors mode in the library preview marks in/out points with live loop playback, then adds just that section.
- **Import text & subtitles** — `.srt`, `.vtt` and `.txt` land as caption clips on the text track, styled like the automatic captions (tolerant parser: CRLF, indexless blocks, renamed files).
- **Voice effects** — **29 voice FX** (robot, radio, megaphone, echo, pitch/character voices, chorus/flanger, reverb, old-recording and more), applied identically in the preview and in the exported file.
- **Visual effects, transitions & animations with rendered demos** — **44 effects** (Hollywood grades, VHS, glitch, rain/snow, People & Beauty), **25 transitions** and **47 animations** (21 entrance + 13 exit + 13 loop/combo). Every catalog tile renders an **AI-generated demo image** (not a real photo) through the very same engine used for preview and export — what you see in the tile is what comes out in the file.
- **AI model catalog** — lists only models that actually run in the app today, with size, speed, accuracy and memory requirements. **Delivered:** Whisper tiny/base/small/medium transcription, 4 voice-transformation engines, Piper pt-BR text-to-speech (2 voices) and MODNet background removal — all local, with model weights downloaded on first use and cached. **Not available:** voice separation, AI denoise and caption translation/correction have no functional model in the app yet and show as empty categories (the one-click audio enhancement is a classic DSP chain, not an AI denoise model).
- **Flexible export** — MP4 / WebM, animated **GIF**, audio-only **WAV** and single-frame **PNG/JPG**; resolution options from **144p up to 4K (2160p)** and fps options of **24, 25, 30, 50 and 60**. The export dialog opens at 1080p and inherits the project's fps (a new project defaults to 1080×1920 at 30 fps; project fps choices are 24/30/60). Vertical 1080p is a true 1080×1920. Subtitles export as `.srt`.
- **Update checker** — the web version checks the site's `version.json`. The desktop app checks GitHub Releases and **downloads updates automatically in the background**, then asks before installing (if you close the app without answering, it installs on quit). Automatic checking can be turned off in Settings.
- **Editable shortcuts** — rebind keys in Settings → Shortcuts.

## Privacy & network

Editing, preview, export and AI inference run locally — your media is not uploaded for any of that. The network is used only when you use a feature that needs it:

- **Stock search** sends your search terms to the source banks listed above (and downloads the items you pick). Pixabay, when you opt in, sends the search through the deployment's `/api/pixabay` proxy unless you use your own key.
- **AI models**: weights (Whisper, MODNet, Piper voices) are downloaded on first use — roughly 7 MB to 750 MB depending on the model — and cached in the browser/app afterwards. Inference itself is local.
- **Feedback**: only if you click send in the feedback dialog (see [Feedback](#feedback)).
- **Update checks**: web reads `version.json` from the site; desktop checks GitHub Releases and auto-downloads updates as described above.
- **Image import by URL/drag**: the image is fetched from its host, falling back to the deployment's `/api/img-proxy` when CORS blocks a direct download.
- **Share links** live in the URL fragment, which browsers never send to a server; stock media in a shared edit may be re-downloaded from its public URL by whoever opens the link.
- Web fonts for caption styles load from Google Fonts.

## Installation

### Web (recommended)

Open **https://galaxycut.vercel.app** in an up-to-date **Chrome or Edge** (the supported browsers — export depends on WebCodecs/MediaRecorder). Nothing to install.

### Linux (AppImage)

1. Download `GalaxyCut-<version>.AppImage` from the [releases page](https://github.com/lucsdevgg/galaxycut/releases/latest) (current builds have no architecture suffix in the file name).
2. Make it executable: `chmod +x GalaxyCut-*.AppImage`
3. Double-click it. When you export, a save dialog lets you choose where the file goes (it opens in `~/Videos/GalaxyCut/`). Your projects live in your Documents folder under `GalaxyCut/Projetos/`, one folder per edit.

### Windows

Download `GalaxyCut-Setup-<version>.exe` from the [releases](https://github.com/lucsdevgg/galaxycut/releases/latest) and install it.

## Development

```bash
npm ci
npm run dev          # editor at http://localhost:3000
npm run build        # static build in out/
npm run typecheck    # types
npm test             # unit tests (engine, parsers, i18n parity)
```

The editor itself is a static export (`out/`): host it on any CDN. The `api/` folder adds **optional serverless functions** (`feedback.js`, `pixabay.js`, `img-proxy.js`) that only run on a host that supports them (the production deploy uses Vercel). On a static-only host the editor still works, but one-click feedback falls back to a pre-filled GitHub issue, the shared Pixabay proxy is unavailable (use your own Pixabay key), and the image-proxy fallback for CORS-blocked images doesn't exist.

### Desktop app (Electron)

```bash
npm run build                                # generates out/
mkdir -p desktop/www && cp -r out/* desktop/www/
cd desktop && npm ci && npx electron .       # runs the app
npx electron-builder --linux AppImage        # builds the AppImage
npx electron-builder --win nsis              # builds the Windows installer
```

### Publishing a new version

1. Update `src/lib/editor/changelog.json` (version + items) and `package.json`'s `version`.
2. Commit to `main` (the site redeploys itself on Vercel).
3. `git tag vY.Z.K && git push origin vY.Z.K` — GitHub Actions builds the AppImage + Windows installer and creates the Release with the **full changelog in the release notes**, plus `latest.json` (legacy checker feed) and `latest.yml`/`latest-linux.yml` (the electron-updater feeds the desktop auto-download uses).

## Structure

```
src/app/                 Next.js app (single page, static export)
src/components/editor/   the whole editor (timeline, panels, home, dialogs)
src/lib/editor/          editor engine (state, playback, render, export, subtitles…)
api/                     optional Vercel serverless functions (feedback, Pixabay proxy, image proxy) + their tests
desktop/                 Electron app (main process, preload, builder config; tests in desktop/test/)
tests/e2e/               end-to-end smoke test (unit tests live next to the code in src/ and api/)
scripts/                 build helpers (version sync, ORT WASM copy, icon generator)
```

## Feedback

Found a bug or have an idea? Use the feedback button inside the editor (top bar). It tries to send **directly** (one click — no account needed): the `/api/feedback` serverless function turns it into a `feedback`-labeled issue in this repo. If one-click sending isn't configured, the dialog falls back to opening a pre-filled issue.

To enable one-click sending, the project owner sets a GitHub token as a Vercel env var (never exposed to the browser):

1. Create a fine-grained PAT with **Issues: Read and write** permission for this repo (GitHub → Settings → Developer settings).
2. Add it to the Vercel project: `vercel env add GITHUB_FEEDBACK_TOKEN production` (paste the token) and redeploy.

That's it — the token lives only on the server side.

The other server-side env var is `PIXABAY_KEY`: set it on the Vercel project to enable the shared Pixabay proxy described above (`vercel env add PIXABAY_KEY production`, then redeploy). It also never reaches the browser; without it, `/api/pixabay` answers `pixabay_not_configured` and the rest of stock search keeps working.

## Related repositories

- [galaxyedition](https://github.com/lucsdevgg/galaxyedition) — the separate AI-assisted editor project (GalaxyCut AI). It is **not** this manual editor and not its distribution channel: GalaxyCut desktop downloads and auto-updates come from this repo's own [releases](https://github.com/lucsdevgg/galaxycut/releases).
- [galaxycut-skills](https://github.com/lucsdevgg/galaxycut-skills) — companion skills repository for GalaxyCut

## License

MIT — see [LICENSE](LICENSE).

## Identity — EDITING SUITE

**Archivo** for the UI (industrial, compact — the face of an NLE) and **Martian Mono** for timecodes and tabular numbers. No template-default fonts (Geist/Inter). The accent color stays user-selectable in settings — that's a feature, not noise. The logo is flat solid color (deep-space navy, sky orbit, amber planet, green play) — no gradients. Note: the raster icons (`public/icon-*.png`, `docs/banner.png`, desktop icons) still carry the previous gradient render; regenerate them from `public/logo.svg` with `npm run gen:icons` (`scripts/gen-icons.mjs`) to match. Note: that script needs Playwright, which is **not** declared in `package.json` — a fresh `npm ci` won't run it until you install Playwright (and its Chromium) yourself.
