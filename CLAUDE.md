# GalaxyCut

Editor de vídeo gratuito que roda 100% no navegador (e como app desktop): timeline multi-track, legendas karaokê automáticas com Whisper local, detector de silêncio, gravação de voz e busca gratuita de música e SFX, sem marca d'água.
Stack: Next.js + TypeScript (export estático), engine do editor em `src/lib/editor/`, componentes em `src/components/editor/` e app desktop Electron em `desktop/`.
Rodar: `npm ci && npm run dev` (http://localhost:3000). Verificar: `npm run build`, `npm run typecheck` e `npm test` (vitest).

# Regras de design
- Nada de gradiente roxo/azul genérico; use cores sólidas com contraste de verdade.
- Nada de fonte padrão sem graça; escolha uma fonte com personalidade pros títulos.
- Nada de hero centralizado com título genérico; layout assimétrico, texto à esquerda.
- Nada de emoji como ícone; use formas, linhas ou SVG simples.
- Nada de cards todos iguais em fileira; varie tamanhos e espaçamentos.
