import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy — GalaxyCut",
  description:
    "GalaxyCut privacy: editing, export and AI run on your device. Your media is not uploaded. Which optional features use the network, and what they send.",
};

const h2 = "mt-8 text-lg font-semibold text-zinc-100";
const p = "mt-3 leading-relaxed text-zinc-300";
const li = "mt-2 leading-relaxed text-zinc-300";

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <p className="text-sm">
        <a href="/" className="text-zinc-400 underline underline-offset-4 hover:text-zinc-200">
          ← Back to the editor
        </a>
      </p>
      <h1 className="mt-6 text-3xl font-bold text-zinc-50">Privacy</h1>
      <p className={p}>
        GalaxyCut is a video editor that runs in your browser (and as a desktop app). Editing,
        preview, export and AI inference happen <strong>on your device</strong> — your media files
        are not uploaded for any of that. There is no account, no analytics and no tracking
        cookies. Your projects autosave to your browser&apos;s local storage/IndexedDB (or, in the
        desktop app, to folders on your disk); clearing browser storage deletes the web copies.
      </p>

      <h2 className={h2}>Optional features that use the network</h2>
      <p className={p}>The network is used only when you use a feature that needs it:</p>
      <ul className="mt-2 list-disc pl-6">
        <li className={li}>
          <strong>Stock search</strong> sends your search terms to the source banks you browse
          (Openverse including Freesound audio, Wikimedia Commons, Internet Archive, The Met, Art
          Institute of Chicago, NASA, Jamendo) and downloads the items you pick. Pexels works
          only with your own free key, which stays in your browser settings. Pixabay is off by
          default; if you opt in to the shared key, your search goes through this deployment&apos;s{" "}
          <code>/api/pixabay</code> proxy so the shared key never reaches your browser — or you
          can use your own Pixabay key instead.
        </li>
        <li className={li}>
          <strong>AI models</strong> (Whisper captions, MODNet background removal, Piper voices)
          are downloaded on first use — roughly 7&nbsp;MB to 750&nbsp;MB depending on the model —
          and cached on your device afterwards. Inference itself is local.
        </li>
        <li className={li}>
          <strong>Feedback</strong> is sent only if you click send in the feedback dialog. It
          becomes a public, <code>feedback</code>-labeled issue in the project&apos;s GitHub
          repository, so do not include anything private in it.
        </li>
        <li className={li}>
          <strong>Update checks</strong>: the web version reads <code>version.json</code> from this
          site; the desktop app checks GitHub Releases.
        </li>
        <li className={li}>
          <strong>Image import by URL</strong>: the image is fetched from its host, falling back to
          this deployment&apos;s <code>/api/img-proxy</code> when CORS blocks a direct download.
        </li>
        <li className={li}>
          <strong>Share links</strong> keep the edit data in the URL fragment, which browsers never
          send to a server. Stock media in a shared edit may be re-downloaded from its public URL
          by whoever opens the link.
        </li>
        <li className={li}>Web fonts for caption styles load from Google Fonts.</li>
      </ul>
      <p className={p}>
        Each of those services receives the usual technical information any web request carries
        (such as your IP address) and handles it under its own privacy policy. The site is hosted
        on Vercel, which may process standard server logs to operate and secure the service.
      </p>

      <h2 className={h2}>Your keys</h2>
      <p className={p}>
        If you paste your own API keys (for example Pexels or Pixabay), they are stored in your
        browser settings on your device and sent only to that provider when you search.
      </p>

      <h2 className={h2}>Contact</h2>
      <p className={p}>
        Questions: open an issue in the{" "}
        <a
          href="https://github.com/lucsdevgg/galaxycut"
          className="underline underline-offset-4 hover:text-zinc-100"
        >
          GitHub repository
        </a>
        .
      </p>
      <p className="mt-8 text-sm text-zinc-500">Last updated: December 18, 2026.</p>
    </main>
  );
}
