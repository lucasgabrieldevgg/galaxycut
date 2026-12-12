// GalaxyCut — onde mora o WASM do ONNX Runtime (Fase 3: self-host).
// Antes o transformers.js vinha de CDN sem SRI e o WASM idem. Agora o JS
// é bundle do app (lockfile = integridade) e o WASM é copiado de
// node_modules pra public/ort/ no build (scripts/copy-ort-wasm.mjs) —
// nenhum código executável vem de CDN. Os PESOS dos modelos continuam
// vindo do Hugging Face na 1ª vez (cacheados depois): são dados, não
// código, e hospedar 40–750MB por modelo não cabe no app.

/** URL absoluta da pasta ort/ servida junto do app (web e desktop). */
export function ortWasmPaths(): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  if (typeof location !== "undefined") {
    return `${location.origin}${base}/ort/`;
  }
  return `${base}/ort/`;
}

/** Aponta o transformers.js pro WASM local + 1 thread (notebook fraco). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function configureTransformersEnv(env: any): void {
  env.allowLocalModels = false;
  env.useBrowserCache = true;
  const wasm = env.backends?.onnx?.wasm;
  if (wasm) {
    wasm.numThreads = 1;
    wasm.wasmPaths = ortWasmPaths();
  }
}
