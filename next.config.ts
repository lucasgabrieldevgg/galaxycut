import type { NextConfig } from "next";

// BASE_PATH: vazio por padrão (raiz — é assim que o site roda na Vercel,
// em https://galaxycut.vercel.app). Só preencha se for hospedar em subpasta.
const basePath = process.env.BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  reactStrictMode: false,
  turbopack: {
    // Piper/Emscripten referencia fs/path no ramo Node (morto no browser);
    // sem o alias o Turbopack recusa o bundle do cliente.
    resolveAlias: {
      fs: { browser: "./src/lib/empty-module.js" },
      path: { browser: "./src/lib/empty-module.js" },
    },
  },
};

export default nextConfig;
