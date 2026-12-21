/**
 * content.js
 * Roda na página do anúncio do Mercado Livre e extrai o título e as imagens da galeria.
 * Seletores baseados no DOM real inspecionado do Mercado Livre.
 */

(function () {
  /**
   * Extrai o ID único da imagem na CDN do Mercado Livre (ex.: "614943-MLA99649251509_112025")
   * para evitar duplicatas entre miniatura e imagem principal.
   */
  function extractImageId(url) {
    if (!url) return null;
    const match = url.match(/(\d+-ML[A-Z]\d+_\d+)/i);
    return match ? match[1] : url;
  }

  /**
   * Obtém a URL de maior resolução a partir do elemento <img> da figura principal.
   * Ordem de preferência:
   * 1. data-zoom (ex.: D_NQ_NP_2X_...-F.webp)
   * 2. Última URL 2x/1200w do srcset
   * 3. src normal (ex.: D_NQ_NP_...-O.webp)
   */
  function getBestImageUrl(imgEl) {
    const zoomUrl = imgEl.getAttribute('data-zoom');
    if (zoomUrl && zoomUrl.startsWith('http')) {
      return zoomUrl;
    }

    const srcset = imgEl.getAttribute('srcset');
    if (srcset) {
      const candidates = srcset
        .split(',')
        .map((part) => part.trim().split(/\s+/)[0])
        .filter((url) => url.startsWith('http'));
      if (candidates.length > 0) {
        return candidates[candidates.length - 1];
      }
    }

    const src = imgEl.getAttribute('src');
    if (src && src.startsWith('http')) {
      return src;
    }

    return null;
  }

  /**
   * A partir da posição de um "[" em um texto JSON, retorna o trecho até o "]" correspondente,
   * respeitando strings. Retorna null se não fechar.
   */
  function sliceBalancedArray(text, start) {
    let depth = 0;
    let inString = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (ch === '\\') i++;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '[' || ch === '{') depth++;
      else if (ch === ']' || ch === '}') {
        depth--;
        if (depth === 0) return text.slice(start, i + 1);
      }
    }
    return null;
  }

  /**
   * Coleta os vídeos do vendedor ("clips"/"shorts") do anúncio.
   * O <video> da página usa uma URL blob: (inútil para download), então lemos a URL HLS (.m3u8)
   * do estado JSON embutido nos <script> da página: "shorts":[{ id, video_url, video_duration, thumbnail }].
   * Vídeos de avaliações de compradores ficam em outra estrutura e são ignorados.
   */
  function collectVideos() {
    const videos = [];
    const seen = new Set();

    document.querySelectorAll('script:not([src])').forEach((script) => {
      const text = script.textContent;
      if (!text || text.indexOf('"shorts":[') === -1) return;

      let from = 0;
      let pos;
      while ((pos = text.indexOf('"shorts":[', from)) !== -1) {
        from = pos + 10;
        const arrayText = sliceBalancedArray(text, pos + 9);
        if (!arrayText) continue;

        let shorts;
        try {
          shorts = JSON.parse(arrayText);
        } catch {
          continue;
        }
        if (!Array.isArray(shorts)) continue;

        shorts.forEach((short) => {
          const url = short && short.video_url;
          if (!url || !/^https?:/.test(url)) return;
          const id = short.id || url;
          if (seen.has(id)) return;
          seen.add(id);

          const thumb = short.thumbnail && short.thumbnail.url && short.thumbnail.url.src;
          videos.push({
            index: videos.length + 1,
            id,
            url,
            type: short.video_type || '',
            duration: Number(short.video_duration) || 0,
            thumbUrl: thumb || ''
          });
        });
      }
    });

    return videos;
  }

  /**
   * Coleta a descrição e a tabela de características do anúncio.
   * - Descrição: p.ui-pdp-description__content (texto com quebras de linha)
   * - Características: linhas .ui-vpp-striped-specs__row (th = nome, .andes-table__column--value = valor)
   */
  function collectListingText() {
    const descEl = document.querySelector('.ui-pdp-description__content');
    // textContent mantém as quebras de linha originais da descrição (o ML usa white-space: pre-wrap)
    const description = descEl ? (descEl.textContent || '').trim() : '';

    const specs = [];
    const seen = new Set();
    document.querySelectorAll('.ui-vpp-striped-specs__row, .andes-table__row').forEach((row) => {
      const nameEl = row.querySelector('th');
      const valueEl = row.querySelector('.andes-table__column--value') || row.querySelector('td');
      if (!nameEl || !valueEl) return;
      const name = nameEl.textContent.trim();
      const value = valueEl.textContent.trim();
      const key = `${name}::${value}`;
      if (!name || !value || seen.has(key)) return;
      seen.add(key);
      specs.push({ name, value });
    });

    return { description, specs };
  }

  /**
   * Coleta o título e a lista de imagens da galeria do anúncio.
   */
  function collectProductData() {
    // 1. Título do anúncio (seletor real: h1.ui-pdp-title)
    const titleEl = document.querySelector('h1.ui-pdp-title');
    const title = titleEl ? titleEl.textContent.trim() : document.title.trim();

    // 2. Galeria principal (seletor real: .ui-pdp-gallery)
    const galleryEl = document.querySelector('.ui-pdp-gallery');
    const images = [];
    const seenIds = new Set();

    if (galleryEl) {
      // Cada slide da galeria fica dentro de .ui-pdp-gallery__wrapper
      const wrappers = galleryEl.querySelectorAll('.ui-pdp-gallery__wrapper');

      wrappers.forEach((wrapper, idx) => {
        const figureImg = wrapper.querySelector('.ui-pdp-gallery__figure img.ui-pdp-gallery__figure__image');
        const thumbImg = wrapper.querySelector('.ui-pdp-gallery__thumbnail img.ui-pdp-image');

        if (!figureImg) return;

        const highResUrl = getBestImageUrl(figureImg);
        if (!highResUrl) return;

        const imageId = extractImageId(highResUrl) || highResUrl;
        if (seenIds.has(imageId)) return;
        seenIds.add(imageId);

        const thumbUrl =
          thumbImg && thumbImg.getAttribute('src') && thumbImg.getAttribute('src').startsWith('http')
            ? thumbImg.getAttribute('src')
            : highResUrl;

        images.push({
          index: idx + 1,
          id: imageId,
          url: highResUrl,
          thumbUrl: thumbUrl,
          alt: figureImg.getAttribute('alt') || title
        });
      });

      // Fallback caso a estrutura interna de wrapper mude mas as imagens da figura continuem lá
      if (images.length === 0) {
        const figureImgs = galleryEl.querySelectorAll('img.ui-pdp-gallery__figure__image');
        figureImgs.forEach((figureImg, idx) => {
          const highResUrl = getBestImageUrl(figureImg);
          if (!highResUrl) return;

          const imageId = extractImageId(highResUrl) || highResUrl;
          if (seenIds.has(imageId)) return;
          seenIds.add(imageId);

          images.push({
            index: idx + 1,
            id: imageId,
            url: highResUrl,
            thumbUrl: figureImg.getAttribute('src') || highResUrl,
            alt: figureImg.getAttribute('alt') || title
          });
        });
      }
    }

    return {
      isProductPage: Boolean(titleEl || galleryEl),
      title,
      images,
      videos: collectVideos(),
      ...collectListingText()
    };
  }

  // Escuta mensagens vindas do popup
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message && message.action === 'GET_PRODUCT_IMAGES') {
      try {
        const data = collectProductData();
        sendResponse({ ok: true, data });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err && err.message ? err.message : 'Erro ao ler imagens da página.'
        });
      }
    }
    return true;
  });
})();

