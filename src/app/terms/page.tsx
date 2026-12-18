import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of use — GalaxyCut",
  description:
    "GalaxyCut terms of use: free local-first video editor, your content stays yours, stock-media licenses are your responsibility to check.",
};

const h2 = "mt-8 text-lg font-semibold text-zinc-100";
const p = "mt-3 leading-relaxed text-zinc-300";

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <p className="text-sm">
        <a href="/" className="text-zinc-400 underline underline-offset-4 hover:text-zinc-200">
          ← Back to the editor
        </a>
      </p>
      <h1 className="mt-6 text-3xl font-bold text-zinc-50">Terms of use</h1>
      <p className={p}>
        GalaxyCut is a free, open-source video editor that runs in your browser or as a desktop
        app. By using it you agree to these terms. If you do not agree, do not use the editor.
      </p>

      <h2 className={h2}>Your content</h2>
      <p className={p}>
        Your media and your edits are yours. Editing and export happen on your device; the project
        claims no rights over what you create, and exports carry no watermark. You are responsible
        for having the rights to the material you edit and publish.
      </p>

      <h2 className={h2}>Stock media licenses</h2>
      <p className={p}>
        Stock search shows results from third-party banks (Openverse/Freesound, Wikimedia Commons,
        Internet Archive, The Met, Art Institute of Chicago, NASA, Jamendo, and — with your own key
        or by opting in — Pexels and Pixabay). Each result shows a license badge (free, credit
        required, non-commercial or unknown). The badge is a guide, not a guarantee: check the
        license on the source page before publishing, credit the author when required, and treat
        unknown licenses as possibly copyrighted. Your use of stock media is governed by that
        media&apos;s license and the source bank&apos;s terms.
      </p>

      <h2 className={h2}>Shared key and fair use</h2>
      <p className={p}>
        The optional shared Pixabay key is a courtesy with a fair-use quota shared between users.
        Do not abuse it (for example with automated scraping); access may be limited or switched
        off to protect the quota. Using your own key avoids the shared limit.
      </p>

      <h2 className={h2}>Feedback</h2>
      <p className={p}>
        Feedback you send from inside the editor becomes a public GitHub issue in the project
        repository. Do not include private or sensitive information in it.
      </p>

      <h2 className={h2}>No warranty</h2>
      <p className={p}>
        GalaxyCut is provided &quot;as is&quot;, without warranty of any kind, as stated in the
        project&apos;s open-source license. Projects autosave locally, but keep your own backups of
        important work — clearing browser storage deletes web projects, and the project is not
        liable for lost edits or for how exported videos are used.
      </p>

      <h2 className={h2}>Changes</h2>
      <p className={p}>
        These terms may be updated as features change; the date below shows the latest revision.
        Continued use after a change means you accept the updated terms. See also the{" "}
        <a href="/privacy" className="underline underline-offset-4 hover:text-zinc-100">
          privacy page
        </a>
        .
      </p>
      <p className="mt-8 text-sm text-zinc-500">Last updated: December 18, 2026.</p>
    </main>
  );
}
