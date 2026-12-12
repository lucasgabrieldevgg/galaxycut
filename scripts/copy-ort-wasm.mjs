// Copia o WASM do ONNX Runtime de node_modules pra public/ort/ (self-host).
// Roda no build: nenhum código executável vem de CDN em runtime.
// O binário (21MB) NÃO entra no git — nasce do lockfile em cada build.
import { copyFile, mkdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = join(root, "node_modules/@huggingface/transformers/dist");
const dstDir = join(root, "public/ort");
const files = ["ort-wasm-simd-threaded.jsep.wasm", "ort-wasm-simd-threaded.jsep.mjs"];

await mkdir(dstDir, { recursive: true });
for (const f of files) {
  const src = join(srcDir, f);
  const dst = join(dstDir, f);
  try {
    const [a, b] = await Promise.all([stat(src), stat(dst).catch(() => null)]);
    if (b && b.size === a.size) continue; // já copiado
  } catch {
    console.warn(`copy-ort-wasm: ${f} não encontrado em node_modules — Whisper vai tentar o padrão da lib`);
    continue;
  }
  await copyFile(src, dst);
  console.log(`copy-ort-wasm: public/ort/${f}`);
}
