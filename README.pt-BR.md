[English](README.md)

# GalaxyCut

[![CI](https://github.com/lucasgabrieldevgg/galaxycut/actions/workflows/ci.yml/badge.svg)](https://github.com/lucasgabrieldevgg/galaxycut/actions/workflows/ci.yml)

<p align="center">
  <img src="docs/banner.png" alt="GalaxyCut — editor de vídeo gratuito, direto no navegador" width="720" />
</p>

**Um editor de vídeo gratuito que roda 100% no seu navegador** (e também como app desktop). Timeline multi-track estilo profissional, legendas karaokê automáticas com Whisper local, detector de silêncio, gravação de voz, busca gratuita de música e SFX — e **sem marca d'água**.

- Web: **https://galaxycut.vercel.app**
- Releases (AppImage Linux + instalador Windows): **https://github.com/lucasgabrieldevgg/galaxycut/releases**

## Por que você vai gostar

- Grátis, sem conta, sem marca d'água, sem assinatura.
- Seus arquivos ficam **no seu aparelho** — nada é enviado para servidor nenhum.
- Legendas automáticas com **IA local** (o Whisper roda na sua própria máquina, num worker em segundo plano — o app nunca trava, e dá para cancelar no meio).
- Feito para criadores de vídeo de todo tipo — clips de jogo, vlogs, tutoriais, shorts ou vídeos longos (9:16, 1:1 e 16:9, além de 4:5, 4:3, 3:2, 21:9 e mais).
- Interface em **português, inglês e espanhol**.

## Recursos

- **Timeline multi-track** — vídeo, áudio e texto; arrastar livre, cortar no playhead, aparar bordas, encaixe magnético, transições e fades.
- **Biblioteca multi-projeto** — tela inicial com todas as suas edições: criar, renomear, duplicar, apagar. No app desktop cada edição vive na própria pasta no disco, com autosave configurável (1–10 min) — à prova de crash, e até o Ctrl+Z sobrevive a reiniciar.
- **Edição visual, direto no preview** — arraste os clips pelo preview, escale pelas alças dos cantos, gire pela alça de cima, com guias magnéticas de centro enquanto move. Todo controle também funciona com números: steppers que aceleram ao segurar, sempre em sincronia com os sliders.
- **Detector de silêncio** — encontra as partes em que ninguém está falando e você escolhe: apagar, silenciar, esconder a cena ou **apagar só o áudio** (o vídeo continua, todo o áudio silencioso some). Vale para todos os clips que usam o arquivo.
- **Extrair áudio** — tira o áudio de um clip como arquivo WAV próprio, reutilizável em qualquer lugar.
- **Legendas karaokê** — transcrição palavra por palavra (Whisper local) com 8 presets prontos; a palavra falada pula na tela. Funciona em vários idiomas (português, inglês, espanhol, francês, alemão, italiano, japonês, coreano, russo e mais).
- **Melhoria de áudio** — cadeia de estúdio em um clique (corte de ruído + compressor + limiter).
- **Gravação de voz** — narração direto do editor, com medidor de decibéis estilo OBS.
- **Busca gratuita de stock** — fotos, vídeos, música e SFX de bancos abertos (Openverse, Freesound, Wikimedia Commons, Internet Archive, Jamendo; Pexels e Pixabay com chaves opcionais). Busque no seu idioma — a tradução é automática. E ainda **stickers de emoji** para jogar direto na timeline.
- **Compartilhar uma edição com um link** — a edição inteira viaja comprimida dentro do fragmento da URL: sem servidor, sem conta, nada enviado. Escolha o que o link permite: só assistir (viewer travado), editar ou pegar uma cópia.
- **Aparar antes da timeline** — o modo tesoura no preview da biblioteca marca entrada/saída com loop ao vivo, e depois adiciona só aquele trecho.
- **Importar texto e legendas** — `.srt`, `.vtt` e `.txt` entram como clips de legenda na track de texto, com o mesmo estilo das legendas automáticas (parser tolerante: CRLF, blocos sem índice, arquivos renomeados).
- **Efeitos de voz** — robô, rádio, megafone e eco, aplicados igual no preview e no arquivo exportado.
- **Efeitos visuais, transições e animações com demos em foto real** — 37 efeitos (grades de Hollywood, VHS, glitch, chuva/neve, People & Beauty), 20 transições e mais de 30 animações de entrada/saída/loop. Cada tile do catálogo renderiza uma foto real pelo mesmo engine do preview e da exportação — o que você vê no tile é o que sai no arquivo.
- **Catálogo de modelos de IA** — cada modelo declara sua tarefa (transcrição hoje; separação de voz, denoise, TTS e mais vindo como pacotes opcionais), com tamanho, velocidade, precisão e requisitos de memória.
- **Exportação flexível** — MP4 / WebM, **GIF** animado, **WAV** só áudio e **PNG** de um frame; de 240p até 8K, 24–60 fps (padrão 1080p/30). Vertical 1080p é 1080×1920 de verdade. Legendas exportam como `.srt`.
- **Verificador de atualização** — o app percebe versões novas, mostra o changelog e pergunta antes de você baixar.
- **Atalhos editáveis** — remapeie teclas em Configurações → Atalhos.

## Instalação

### Web (recomendado)

Abra **https://galaxycut.vercel.app** num Chrome/Edge atualizado. Nada para instalar.

### Linux (AppImage)

1. Baixe `GalaxyCut-<versao>-x86_64.AppImage` da [página de releases](https://github.com/lucasgabrieldevgg/galaxycut/releases/latest).
2. Torne executável: `chmod +x GalaxyCut-*.AppImage`
3. Dê dois cliques. Os vídeos exportados caem em `~/Videos/GalaxyCut/` com nomes únicos (`GalaxyCut_AAAA-MM-DD_HH-MM-SS.mp4`) — seus outros vídeos nunca são sobrescritos. Seus projetos vivem em `~/Documents/GalaxyCut/Projetos/`, uma pasta por edição.

### Windows

Baixe `GalaxyCut-Setup-<versao>.exe` dos [releases](https://github.com/lucasgabrieldevgg/galaxycut/releases/latest) e instale.

## Desenvolvimento

```bash
npm ci
npm run dev          # editor em http://localhost:3000
npm run build        # build estático em out/
npm run typecheck    # tipos
npm test             # testes unitários (engine, parsers, paridade i18n)
```

O app é 100% estático (sem servidor): hospede em qualquer CDN.

### App desktop (Electron)

```bash
npm run build                                # gera out/
mkdir -p desktop/www && cp -r out/* desktop/www/
cd desktop && npm ci && npx electron .       # roda o app
npx electron-builder --linux AppImage        # gera o AppImage
npx electron-builder --win nsis              # gera o instalador Windows
```

### Publicar uma versão nova

1. Atualize `src/lib/editor/changelog.json` (versão + itens) e a `version` do `package.json`.
2. Commit na `main` (o site se redeploya sozinho na Vercel).
3. `git tag vY.Z.K && git push origin vY.Z.K` — o GitHub Actions gera o AppImage + instalador Windows e cria a Release com o **changelog completo nas notas**, além do `latest.json` que o verificador de atualização do app lê.

## Estrutura

```
src/app/                 app Next.js (página única, export estático)
src/components/editor/   o editor inteiro (timeline, painéis, home, diálogos)
src/lib/editor/          engine do editor (estado, playback, render, export, legendas…)
desktop/                 app Electron (processo principal, preload, config do builder)
scripts/                 ajudantes de build (sync de versão, gerador de ícones)
```

## Feedback

Achou um bug ou tem uma ideia? Use o botão de feedback dentro do editor (barra de cima). Ele tenta enviar **direto** (um clique — sem conta): a função serverless `/api/feedback` transforma em issue com label `feedback` neste repo. Se o envio em um clique não estiver configurado, o diálogo cai para abrir uma issue pré-preenchida.

Para habilitar o envio em um clique, o dono do projeto define um token do GitHub como env var na Vercel (nunca exposto ao navegador): crie um PAT fine-grained com permissão **Issues: Read and write** para este repo e adicione ao projeto Vercel como `GITHUB_FEEDBACK_TOKEN` (production), depois redeploy. O token vive só no lado do servidor.

## Repositórios relacionados

- [galaxycut-ai-releases](https://github.com/lucasgabrieldevgg/galaxycut-ai-releases) — canal de distribuição do app desktop (AppImage Linux, instalador sem FUSE e feed de auto-update)
- [galaxycut-skills](https://github.com/lucasgabrieldevgg/galaxycut-skills) — repositório de skills companheiras do GalaxyCut

## Licença

MIT — veja [LICENSE](LICENSE).

## Identidade — SALA DE MONTAGEM

**Archivo** na UI (industrial, compacta — a cara de um NLE) e **Martian Mono** em timecodes e números tabulares. Nada de fonte padrão de template (Geist/Inter). A cor de acento continua escolhível pelo usuário nas configurações — isso é recurso, não ruído. A logo é cor sólida chapada (azul-noite profundo, órbita celeste, planeta âmbar, play verde) — sem gradientes. Nota: os ícones raster (`public/icon-*.png`, `docs/banner.png`, ícones desktop) ainda carregam o render anterior com gradiente; regenere a partir de `public/logo.svg` com `scripts/gen-icons.mjs` (Playwright) para igualar.
