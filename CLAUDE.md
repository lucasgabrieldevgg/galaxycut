# GalaxyCut

Editor de vídeo gratuito manual (sem IA generativa de edição; o editor com IA é o projeto separado `galaxyedition`): roda no navegador e como app desktop Electron, sem marca d'água. Timeline multi-track, legendas karaokê com Whisper local, detector de silêncio, gravação de voz e busca de stock.
Stack: Next.js + TypeScript (export estático em `out/`), engine em `src/lib/editor/`, componentes em `src/components/editor/`, desktop em `desktop/` e funções serverless OPCIONAIS em `api/` (`feedback.js`, `pixabay.js`, `img-proxy.js` — só rodam em host tipo Vercel; deploy só estático perde feedback em um clique, proxy compartilhado do Pixabay e fallback de proxy de imagem).
Rodar: `npm ci && npm run dev` (http://localhost:3000). Verificar: `npm run build`, `npm run typecheck` e `npm test` (vitest; testes unitários junto do código em `src/` e `api/`, smoke em `tests/e2e/`, testes do desktop com `npm test` dentro de `desktop/`).

# Fatos que a documentação precisa manter honestos
- Privacidade/rede: edição, exportação e inferência de IA são locais e mídia não é enviada pra isso; rede só em busca de stock (termos vão pros bancos), download de pesos de modelo no 1º uso (Whisper/MODNet/Piper, depois cache), feedback ao clicar enviar, checagem de atualização, import de imagem por URL e fontes do Google Fonts.
- Export: 144p–4K (2160p), fps 24/25/30/50/60; diálogo abre em 1080p herdando fps do projeto (projeto novo: 1080×1920, 30 fps; fps do projeto 24/30/60). Web suportada: Chrome/Edge atualizados (WebCodecs/MediaRecorder).
- Contagens atuais: 44 efeitos, 25 transições, 47 animações (21 entrada + 13 saída + 13 combo), 12 presets de legenda, 29 efeitos de voz. Fotos demo dos catálogos são imagens geradas por IA, não fotos reais.
- IA entregue: Whisper tiny/base/small/medium, transformação de voz (4), TTS Piper pt-BR (2 vozes), remoção de fundo MODNet. Indisponível (sem modelo funcional): separação de voz, denoise por IA, tradução/correção de legenda. Catálogo não lista modelo fictício.
- Stock: selo de licença por resultado (livre/crédito/não comercial/desconhecida); tradução de busca é só dicionário PT→EN embutido. Pixabay é opt-in desligado por padrão, com limite justo dinâmico via proxy `/api/pixabay` (env de servidor `PIXABAY_KEY`, nunca no navegador; sem ela, Pixabay indisponível e resto funciona) ou chave própria da pessoa (cota dela; caminho no desktop/estático).
- Compartilhar por link: estrutura da edição no fragmento da URL, SEM arquivos de mídia (stock com URL pública pode rebaixar; arquivo local chega faltando).
- Autosave: navegador com debounce em armazenamento local/IndexedDB; desktop em disco por pasta de projeto, configurável 1/2/3/5/10 min ou desligado (padrão 2), snapshot com histórico de undo.
- Desktop: auto-update BAIXA sozinho em segundo plano (electron-updater, feeds `latest.yml`/`latest-linux.yml` dos releases deste repo `lucsdevgg/galaxycut`), pergunta pra instalar e instala na saída se fechar sem responder. AppImage atual: `GalaxyCut-<versao>.AppImage` (sem sufixo de arquitetura); Windows: `GalaxyCut-Setup-<versao>.exe`.
- Env de servidor (Vercel, nunca no navegador): `GITHUB_FEEDBACK_TOKEN` (feedback vira issue) e `PIXABAY_KEY` (proxy Pixabay).
- `npm run gen:icons` aponta pra `scripts/gen-icons.mjs`, mas Playwright não é dependência declarada: `npm ci` limpo não roda até instalar Playwright + Chromium manualmente.

# Regras de design
- Nada de gradiente roxo/azul genérico; use cores sólidas com contraste de verdade.
- Nada de fonte padrão sem graça; escolha uma fonte com personalidade pros títulos.
- Nada de hero centralizado com título genérico; layout assimétrico, texto à esquerda.
- Nada de emoji como ícone; use formas, linhas ou SVG simples.
- Nada de cards todos iguais em fileira; varie tamanhos e espaçamentos.
