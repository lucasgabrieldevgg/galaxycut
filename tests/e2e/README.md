# GalaxyCut — smoke e2e de UI

Sem dependência nova: se `playwright`/`playwright-core` já estiver resolvível
no repo, o harness usa Playwright; senão usa o Chromium já instalado na
máquina via CDP puro (Node ≥ 22, `WebSocket`/`fetch` nativos). Nada é
instalado por este script, e ele não edita `src/` nem `package.json`.

## Rodar

```bash
node tests/e2e/smoke.mjs
```

Sem `E2E_BASE_URL`, sobe `next dev` local na porta 3217 e derruba no fim.
Screenshots + `report.json`/`report.md` vão para `tests/e2e/artifacts/`
(ou `E2E_OUT_DIR`).

```bash
E2E_OUT_DIR=~/workspace/your_files/galaxycut-fase1-e2e node tests/e2e/smoke.mjs
E2E_BASE_URL=http://127.0.0.1:3000 node tests/e2e/smoke.mjs   # servidor já no ar
E2E_VIEWPORTS=390x844,1366x768 node tests/e2e/smoke.mjs
E2E_DRIVER=cdp node tests/e2e/smoke.mjs                       # força CDP
CHROME_PATH=/caminho/chrome node tests/e2e/smoke.mjs
```

## O que ele prova, por viewport (390×844, 844×390, 768×1024, 1366×768)

Seed antes do load (pt-BR, onboarding feito, intro sem som para não cair no
portão de autoplay, sem checagem de update, sem tour guiado) e então:

1. Intro aparece, botão `[data-skip]` visível e dentro do viewport, sem
   overflow horizontal → screenshot `*-01-intro.png`.
2. Clique real no Skip fecha a intro.
3. Home: "Nova edição" visível no viewport, sem overflow → `*-02-home.png`.
4. Diálogo: "Criar edição" visível no viewport (posição inicial; se nascer
   fora da tela o harness rola até ele pra continuar, mas o check reprova),
   sem overflow →
   `*-03-new-project.png`.
5. Editor: "Exportar"/"Export" visível, dentro do viewport (não cortado),
   único (sem duplicado embaixo), sem overflow → `*-04-editor.png`.
6. Nenhum `pageerror`; `console.error` entra no relatório como aviso.

Overflow = `scrollWidth` do documento/body maior que `innerWidth + 1`; o
relatório lista elementos ofensores não cortados por ancestral
`overflow: hidden/clip` para ajudar o diagnóstico.

## Se um dia entrarem com Playwright de verdade

`npm i -D playwright` (decisão do dono — não feita aqui) e o mesmo script
passa a usar o driver Playwright automaticamente, reaproveitando o Chromium
encontrado via `executablePath`. Os seletores são estáveis: `[data-skip]` na
intro e texto exato dos botões ("Nova edição", "Criar edição",
"Exportar"/"Export").

> Nota: `tests/` está no `.gitignore` do repo — para versionar este harness é
> preciso liberar `tests/e2e/` no `.gitignore` (fora do escopo desta fase).
