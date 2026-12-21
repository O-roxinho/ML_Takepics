# Projeto: Extensão Chrome "ML Imagens JPG"

> Documento de especificação para ser usado como contexto em uma IDE com assistente de IA.

---

## 1. Visão geral

Extensão para Google Chrome (Manifest V3) que, com um clique, pega as imagens da página de um anúncio do Mercado Livre em que o usuário já está, converte de **WebP para JPG** e salva no computador, em uma subpasta organizada (ou em uma pasta escolhida pelo usuário).

**Objetivo de longo prazo:** virar uma ferramenta de apoio para criar anúncios no Mercado Livre (imagens, título, descrição), mas o foco inicial é só resolver a parte chata das imagens.

## 2. Problema

O Mercado Livre entrega as imagens dos produtos em formato **WebP**. Ao tentar salvar, o arquivo vem como `.webp`, que muitos sistemas, marketplaces e editores não aceitam. Hoje o processo é manual: abrir cada imagem, salvar, converter em site externo, renomear, organizar. É lento e repetitivo.

## 3. Decisões já tomadas

- **Formato do produto:** extensão do Google Chrome, Manifest V3.
- **Sem servidor:** toda a conversão acontece localmente no navegador.
- **Não é necessário salvar HTML/CSS da página.** A extensão apenas lê as URLs das imagens no DOM, baixa e converte.
- **Linguagem:** JavaScript puro na Fase 1 (sem build, para carregar direto no Chrome). Migrar para TypeScript depois é opcional.
- **Desenvolvimento:** a IA escreve o código; o desenvolvedor (Marcelo) testa no Chrome e guia o rumo.

## 4. Escopo por fases

### Fase 1: Protótipo funcional
- [x] Estrutura básica da extensão (manifest, popup, content script, service worker).
- [x] Detectar que a aba atual é uma página de anúncio do Mercado Livre.
- [x] Coletar as URLs das imagens da galeria do anúncio e exibir miniaturas no popup.
- [x] Botão "Salvar como JPG" que baixa **uma** imagem convertida.

### Fase 2: Uso real
- [x] Botão "Salvar todas" com download em lote.
- [x] Subpasta automática dentro de Downloads, nomeada pelo título do anúncio (ex.: `ML-Imagens/titulo-do-produto/01.jpg`).
- [x] Nomes numerados e sem caracteres inválidos.
- [x] Marcar/desmarcar quais imagens salvar.
- [x] Opção de qualidade do JPG (padrão 0.92).
- [x] Tratamento de transparência: fundo branco ao converter.
- [ ] Opção de baixar tudo em um único `.zip` (JSZip).

### Fase 3: Pasta escolhida pelo usuário
- [ ] Página de opções onde o usuário escolhe a pasta de destino via `showDirectoryPicker()` (File System Access API).
- [ ] Guardar o handle da pasta no IndexedDB e pedir permissão novamente quando necessário.
- [ ] Fallback para Downloads se não houver pasta configurada.

### Fase 4: Apoio à criação do anúncio (futuro)
- [ ] Copiar título e descrição do anúncio.
- [ ] Redimensionar/padronizar imagens (tamanho mínimo exigido pelo Mercado Livre, proporção, fundo).
- [ ] Revisar exigências atuais do Mercado Livre antes de implementar.

### Fase 5: Publicação (opcional)
- [ ] Ícones, página de apresentação, política de privacidade e publicação na Chrome Web Store.

## 5. Seletores reais inspecionados (DOM do Mercado Livre)

- **Título do anúncio:** `h1.ui-pdp-title`
- **Container da galeria:** `.ui-pdp-gallery`
- **Imagens principais da galeria:** `.ui-pdp-gallery__figure img.ui-pdp-gallery__figure__image`
  - Atributo `data-zoom`: URL em máxima resolução (`D_NQ_NP_2X_...-F.webp`, 2x zoom)
  - Atributo `src`: URL padrão (`D_NQ_NP_...-O.webp`)
  - Atributo `srcset`: contém variações `-B.webp`, `-L.webp`, `-F.webp 1200w`, `-F.webp 2x`
- **Miniaturas da galeria:** `.ui-pdp-gallery__thumbnail img.ui-pdp-image` (`D_Q_NP_...-R.webp`)


### Vídeo do anúncio (clip do vendedor)

- O `<video>` visível na galeria (`#main-video video.vjs-tech`, player video.js) usa `src="blob:..."` (Media Source). **Não dá para baixar pelo DOM.**
- A URL real vem do estado JSON embutido em `<script>` inline: `"shorts":[{ "id", "video_url", "video_type": "application/x-mpegURL", "video_duration", "thumbnail": { "url": { "src" } } }]`.
- `video_url` é uma playlist HLS master (`http2.mlstatic.com/storage/shorts-api/.../<id>.m3u8`) com variantes 720x1280 / 480x854 / 360x640 em `video-static-clips.mms.mlstatic.com/.../stream-N/index.m3u8`.
- As variantes têm segmentos MPEG-TS (`seg-000.ts`...) de 2 s, sem criptografia. Concatenar os bytes gera um `.ts` válido (H.264 + AAC).
- Vídeos de **avaliações de compradores** (`preview_url` `.mp4` e `video-vod-clips.../master.m3u8`) ficam em outra estrutura e não são do vendedor. Hoje são ignorados.
- Implementação: `content.js` (`collectVideos`) + `lib/hls.js` (`downloadHlsVideo`). Os segmentos são convertidos para MP4 (sem recodificar) com `lib/vendor/mux-mp4.min.js` (mux.js 6.3.0, Apache-2.0, licença em `lib/vendor/mux.js-LICENSE.txt`). O arquivo é salvo em `ML-Imagens/<titulo>/video-01.mp4`. Sem a mux.js, cai para `.ts`.

### Descrição e características (prompt de infográfico)

- **Descrição:** `p.ui-pdp-description__content` (usar `textContent`, que mantém as quebras de linha).
- **Características principais:** linhas `.ui-vpp-striped-specs__row` → nome em `th`, valor em `.andes-table__column--value`.
- Implementação: `content.js` (`collectListingText`) + `lib/prompt.js` (`DEFAULT_PROMPT_TEMPLATE`, `buildPrompt`). O popup monta o prompt com `{titulo}`, `{caracteristicas}` e `{descricao}`, copia e abre o Gemini (colar manualmente) ou o Claude (`claude.ai/new?q=`). O modelo editado fica salvo em `chrome.storage.local` (`promptTemplate`).
