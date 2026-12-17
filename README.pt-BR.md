[English](README.md)

# GalaxyCut

[![CI](https://github.com/lucsdevgg/galaxycut/actions/workflows/ci.yml/badge.svg)](https://github.com/lucsdevgg/galaxycut/actions/workflows/ci.yml)

<p align="center">
  <img src="docs/banner.png" alt="GalaxyCut — editor de vídeo gratuito, direto no navegador" width="720" />
</p>

**Um editor de vídeo gratuito que roda no seu navegador** (e também como app desktop). Edição, exportação e inferência de IA acontecem **no seu aparelho**; a rede só é usada nas coisas opcionais listadas em [Privacidade e rede](#privacidade-e-rede). Timeline multi-track estilo profissional, legendas karaokê automáticas com Whisper local, detector de silêncio, gravação de voz, busca de música e SFX em bancos de stock — e **sem marca d'água**.

- Web: **https://galaxycut.vercel.app**
- Releases (AppImage Linux + instalador Windows): **https://github.com/lucsdevgg/galaxycut/releases**

## Por que você vai gostar

- Grátis, sem conta, sem marca d'água, sem assinatura.
- Suas mídias ficam **no seu aparelho** — editar e exportar nunca envia seus arquivos. Alguns recursos opcionais usam a rede (busca de stock, download de modelos de IA no primeiro uso, feedback, checagem de atualização); veja a lista completa em [Privacidade e rede](#privacidade-e-rede).
- Legendas automáticas com **IA local** (o Whisper roda na sua própria máquina, num worker em segundo plano — dá para cancelar no meio). Os pesos do modelo são baixados uma vez no primeiro uso e ficam em cache; seu áudio não é enviado para lugar nenhum para transcrever.
- **Limite de navegador:** use **Chrome ou Edge** atualizados na versão web. A exportação depende de WebCodecs/MediaRecorder, que outros navegadores podem não oferecer — neles, recursos (principalmente exportar) podem ficar indisponíveis ou degradados.
- Feito para criadores de vídeo de todo tipo — clips de jogo, vlogs, tutoriais, shorts ou vídeos longos (9:16, 1:1 e 16:9, além de 4:5, 4:3, 3:2, 21:9 e mais).
- Interface em **português, inglês e espanhol**.

## Recursos

- **Timeline multi-track** — vídeo, áudio e texto; arrastar livre, cortar no playhead, aparar bordas, encaixe magnético, transições e fades.
- **Biblioteca multi-projeto** — tela inicial com todas as suas edições: criar, renomear, duplicar, apagar. No navegador, os projetos têm autosave (com debounce) no armazenamento local/IndexedDB. No app desktop cada edição vive na própria pasta no disco, com autosave em disco configurável (1, 2, 3, 5 ou 10 min, ou desligado; padrão 2 min) — o snapshot salvo inclui o histórico de desfazer, então o Ctrl+Z pode sobreviver a reiniciar.
- **Edição visual, direto no preview** — arraste os clips pelo preview, escale pelas alças dos cantos, gire pela alça de cima, com guias magnéticas de centro enquanto move. Todo controle também funciona com números: steppers que aceleram ao segurar, sempre em sincronia com os sliders.
- **Detector de silêncio** — encontra as partes em que ninguém está falando e você escolhe: apagar, silenciar, esconder a cena ou **apagar só o áudio** (o vídeo continua, todo o áudio silencioso some). Vale para todos os clips que usam o arquivo.
- **Extrair áudio** — tira o áudio de um clip como arquivo WAV próprio, reutilizável em qualquer lugar.
- **Legendas karaokê** — transcrição palavra por palavra (Whisper local) com **12 presets de legenda**; a palavra falada pula na tela. Funciona em vários idiomas (português, inglês, espanhol, francês, alemão, italiano, japonês, coreano, russo e mais).
- **Melhoria de áudio** — cadeia de estúdio em um clique (corte de ruído + compressor + limiter).
- **Gravação de voz** — narração direto do editor, com medidor de decibéis estilo OBS.
- **Busca de stock** — fotos, vídeos, música e SFX de bancos abertos. Dependendo da aba, as fontes incluem Openverse (incluindo áudio do Freesound), Wikimedia Commons, Internet Archive, The Met, Art Institute of Chicago e NASA; o Pexels precisa da sua chave gratuita, e faixas curadas do Jamendo entram para Shorts. Cada resultado mostra um **selo de licença** (livre / precisa crédito / não comercial / desconhecida) — confira antes de publicar, cite o autor quando o selo pedir e trate licença desconhecida como possivelmente protegida. Termos de busca em português são traduzidos para inglês por um **dicionário PT→EN embutido, e só isso** (palavra por palavra; palavra desconhecida passa como está — não há serviço geral de tradução, e outros idiomas não são traduzidos automaticamente). E ainda **stickers de emoji** para jogar direto na timeline.
- **Pixabay (opt-in, desligado por padrão)** — fotos/vídeos do Pixabay só entram na busca depois que você marca a caixa, lê o aviso e confirma. Sem chave própria, a busca passa pelo proxy compartilhado do deploy web (`/api/pixabay`, chave só no servidor na env `PIXABAY_KEY`): o limite compartilhado é dividido de forma **justa e dinâmica** entre quem está buscando naquele minuto (teto global de 90 buscas/min no upstream, parte justa por pessoa, prioridade na fila para quem ainda não buscou, e busca repetida vindo de cache de 24h sem gastar cota). Com sua chave gratuita do Pixabay, as buscas usam só a sua cota — e é também o caminho para usar o Pixabay no app desktop ou num deploy só estático, onde o proxy compartilhado não existe. Se `PIXABAY_KEY` não estiver configurada no servidor, o Pixabay fica simplesmente indisponível e as outras fontes seguem funcionando.
- **Compartilhar uma edição com um link** — a estrutura da edição (tracks, clips, textos, efeitos) viaja comprimida dentro do fragmento da URL: sem servidor, sem conta, e o fragmento nunca é enviado a servidor nenhum. **Os arquivos de mídia não vão no link** — itens de stock com URL pública podem ser baixados de novo pelo navegador de quem recebe, mas arquivos locais chegam como placeholders faltando, então quem recebe precisa desses arquivos por fora. Escolha o que o link permite: só assistir (viewer travado), editar ou pegar uma cópia.
- **Aparar antes da timeline** — o modo tesoura no preview da biblioteca marca entrada/saída com loop ao vivo, e depois adiciona só aquele trecho.
- **Importar texto e legendas** — `.srt`, `.vtt` e `.txt` entram como clips de legenda na track de texto, com o mesmo estilo das legendas automáticas (parser tolerante: CRLF, blocos sem índice, arquivos renomeados).
- **Efeitos de voz** — **29 efeitos de voz** (robô, rádio, megafone, eco, vozes de personagem com pitch, chorus/flanger, reverb, gravação antiga e mais), aplicados igual no preview e no arquivo exportado.
- **Efeitos visuais, transições e animações com demos renderizadas** — **44 efeitos** (grades de Hollywood, VHS, glitch, chuva/neve, People & Beauty), **25 transições** e **47 animações** (21 de entrada + 13 de saída + 13 de loop/combo). Cada tile do catálogo renderiza uma **imagem de demonstração gerada por IA** (não é foto real) pelo mesmo engine do preview e da exportação — o que você vê no tile é o que sai no arquivo.
- **Catálogo de modelos de IA** — lista só modelo que roda de verdade no app hoje, com tamanho, velocidade, precisão e requisitos de memória. **Entregue:** transcrição Whisper tiny/base/small/medium, 4 motores de transformação de voz, TTS pt-BR Piper (2 vozes) e remoção de fundo MODNet — tudo local, com pesos baixados no primeiro uso e em cache depois. **Indisponível:** separação de voz, denoise por IA e tradução/correção de legendas ainda não têm modelo funcional no app e aparecem como categorias vazias (a melhoria de áudio em um clique é uma cadeia DSP clássica, não um modelo de denoise por IA).
- **Exportação flexível** — MP4 / WebM, **GIF** animado, **WAV** só áudio e **PNG/JPG** de um frame; opções de resolução de **144p até 4K (2160p)** e opções de fps de **24, 25, 30, 50 e 60**. O diálogo de exportação abre em 1080p e herda o fps do projeto (projeto novo nasce 1080×1920 a 30 fps; as opções de fps do projeto são 24/30/60). Vertical 1080p é 1080×1920 de verdade. Legendas exportam como `.srt`.
- **Verificador de atualização** — a versão web lê o `version.json` do site. O app desktop checa os Releases do GitHub e **baixa a atualização automaticamente em segundo plano**, depois pergunta antes de instalar (se você fechar o app sem responder, instala na saída). Dá para desligar a checagem automática nas Configurações.
- **Atalhos editáveis** — remapeie teclas em Configurações → Atalhos.

## Privacidade e rede

Edição, preview, exportação e inferência de IA rodam localmente — sua mídia não é enviada para nada disso. A rede só é usada quando você usa um recurso que precisa dela:

- **Busca de stock** envia seus termos de busca para os bancos listados acima (e baixa os itens que você escolher). O Pixabay, quando você ativa, manda a busca pelo proxy `/api/pixabay` do deploy, a menos que você use sua própria chave.
- **Modelos de IA**: os pesos (Whisper, MODNet, vozes Piper) são baixados no primeiro uso — de ~7 MB a 750 MB conforme o modelo — e ficam em cache no navegador/app depois. A inferência em si é local.
- **Feedback**: só se você clicar em enviar no diálogo de feedback (veja [Feedback](#feedback)).
- **Checagem de atualização**: a web lê o `version.json` do site; o desktop checa os Releases do GitHub e baixa atualizações automaticamente, como descrito acima.
- **Importar imagem por URL/arrastar**: a imagem é baixada do host dela, com fallback para o `/api/img-proxy` do deploy quando o CORS bloqueia o download direto.
- **Links de compartilhamento** vivem no fragmento da URL, que o navegador nunca envia a servidor; mídia de stock numa edição compartilhada pode ser baixada de novo da URL pública por quem abrir o link.
- Fontes web dos estilos de legenda carregam do Google Fonts.

## Instalação

### Web (recomendado)

Abra **https://galaxycut.vercel.app** num **Chrome ou Edge** atualizado (os navegadores suportados — exportar depende de WebCodecs/MediaRecorder). Nada para instalar.

### Linux (AppImage)

1. Baixe `GalaxyCut-<versao>.AppImage` da [página de releases](https://github.com/lucsdevgg/galaxycut/releases/latest) (builds atuais não têm sufixo de arquitetura no nome do arquivo).
2. Torne executável: `chmod +x GalaxyCut-*.AppImage`
3. Dê dois cliques. Ao exportar, um diálogo de salvar deixa você escolher onde o arquivo vai (ele abre em `~/Videos/GalaxyCut/`). Seus projetos vivem na sua pasta Documentos, em `GalaxyCut/Projetos/`, uma pasta por edição.

### Windows

Baixe `GalaxyCut-Setup-<versao>.exe` dos [releases](https://github.com/lucsdevgg/galaxycut/releases/latest) e instale.

## Desenvolvimento

```bash
npm ci
npm run dev          # editor em http://localhost:3000
npm run build        # build estático em out/
npm run typecheck    # tipos
npm test             # testes unitários (engine, parsers, paridade i18n)
```

O editor em si é um export estático (`out/`): hospede em qualquer CDN. A pasta `api/` adiciona **funções serverless opcionais** (`feedback.js`, `pixabay.js`, `img-proxy.js`) que só rodam num host que as suporte (o deploy de produção usa Vercel). Num host só estático o editor continua funcionando, mas o feedback em um clique cai para issue pré-preenchida no GitHub, o proxy compartilhado do Pixabay fica indisponível (use sua própria chave do Pixabay) e o fallback de proxy de imagem para imagens bloqueadas por CORS não existe.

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
3. `git tag vY.Z.K && git push origin vY.Z.K` — o GitHub Actions gera o AppImage + instalador Windows e cria a Release com o **changelog completo nas notas**, além do `latest.json` (feed do verificador antigo) e de `latest.yml`/`latest-linux.yml` (feeds do electron-updater que o download automático do desktop usa).

## Estrutura

```
src/app/                 app Next.js (página única, export estático)
src/components/editor/   o editor inteiro (timeline, painéis, home, diálogos)
src/lib/editor/          engine do editor (estado, playback, render, export, legendas…)
api/                     funções serverless opcionais da Vercel (feedback, proxy Pixabay, proxy de imagem) + testes delas
desktop/                 app Electron (processo principal, preload, config do builder; testes em desktop/test/)
tests/e2e/               smoke test ponta a ponta (testes unitários vivem junto do código em src/ e api/)
scripts/                 ajudantes de build (sync de versão, cópia do WASM do ORT, gerador de ícones)
```

## Feedback

Achou um bug ou tem uma ideia? Use o botão de feedback dentro do editor (barra de cima). Ele tenta enviar **direto** (um clique — sem conta): a função serverless `/api/feedback` transforma em issue com label `feedback` neste repo. Se o envio em um clique não estiver configurado, o diálogo cai para abrir uma issue pré-preenchida.

Para habilitar o envio em um clique, o dono do projeto define um token do GitHub como env var na Vercel (nunca exposto ao navegador): crie um PAT fine-grained com permissão **Issues: Read and write** para este repo e adicione ao projeto Vercel como `GITHUB_FEEDBACK_TOKEN` (production), depois redeploy. O token vive só no lado do servidor.

A outra env var do lado do servidor é `PIXABAY_KEY`: defina no projeto Vercel para habilitar o proxy compartilhado do Pixabay descrito acima (`vercel env add PIXABAY_KEY production`, depois redeploy). Ela também nunca chega ao navegador; sem ela, `/api/pixabay` responde `pixabay_not_configured` e o resto da busca de stock segue funcionando.

## Repositórios relacionados

- [galaxyedition](https://github.com/lucsdevgg/galaxyedition) — o projeto separado do editor com IA (GalaxyCut AI). Ele **não** é este editor manual nem o canal de distribuição dele: downloads desktop e auto-update do GalaxyCut vêm dos [releases](https://github.com/lucsdevgg/galaxycut/releases) deste próprio repo.
- [galaxycut-skills](https://github.com/lucsdevgg/galaxycut-skills) — repositório de skills companheiras do GalaxyCut

## Licença

MIT — veja [LICENSE](LICENSE).

## Identidade — SALA DE MONTAGEM

**Archivo** na UI (industrial, compacta — a cara de um NLE) e **Martian Mono** em timecodes e números tabulares. Nada de fonte padrão de template (Geist/Inter). A cor de acento continua escolhível pelo usuário nas configurações — isso é recurso, não ruído. A logo é cor sólida chapada (azul-noite profundo, órbita celeste, planeta âmbar, play verde) — sem gradientes. Nota: os ícones raster (`public/icon-*.png`, `docs/banner.png`, ícones desktop) ainda carregam o render anterior com gradiente; regenere a partir de `public/logo.svg` com `npm run gen:icons` (`scripts/gen-icons.mjs`) para igualar. Nota: esse script precisa do Playwright, que **não** está declarado no `package.json` — um `npm ci` limpo não roda o script até você instalar o Playwright (e o Chromium dele) por conta própria.
