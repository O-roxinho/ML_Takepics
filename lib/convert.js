/**
 * lib/convert.js
 * Converte um Blob de imagem (WebP/PNG/JPG) para um Blob JPEG com fundo branco.
 * Opcionalmente padroniza imagens menores que 1200x1200 para 1200x1200 px (centralizadas e sem distorção).
 */

/**
 * Calcula as dimensões do canvas e o posicionamento da imagem.
 * Se ensureMin1200 for true e a imagem tiver largura < 1200 ou altura < 1200,
 * cria um quadro 1200x1200 com fundo branco e redimensiona a imagem proporcionalmente (contain).
 *
 * @param {number} srcWidth
 * @param {number} srcHeight
 * @param {boolean} ensureMin1200
 */
function computeDrawLayout(srcWidth, srcHeight, ensureMin1200) {
  const MIN_SIZE = 1200;

  if (ensureMin1200 && (srcWidth < MIN_SIZE || srcHeight < MIN_SIZE)) {
    const scale = Math.min(MIN_SIZE / srcWidth, MIN_SIZE / srcHeight);
    const drawWidth = Math.round(srcWidth * scale);
    const drawHeight = Math.round(srcHeight * scale);
    const offsetX = Math.round((MIN_SIZE - drawWidth) / 2);
    const offsetY = Math.round((MIN_SIZE - drawHeight) / 2);

    return {
      canvasWidth: MIN_SIZE,
      canvasHeight: MIN_SIZE,
      drawWidth,
      drawHeight,
      offsetX,
      offsetY
    };
  }

  return {
    canvasWidth: srcWidth,
    canvasHeight: srcHeight,
    drawWidth: srcWidth,
    drawHeight: srcHeight,
    offsetX: 0,
    offsetY: 0
  };
}

/**
 * Converte um Blob de imagem para JPEG preenchendo transparência/bordas com branco (#ffffff).
 * @param {Blob} blob - Blob original da imagem baixada.
 * @param {number|Object} [optionsOrQuality=0.92] - Qualidade (0..1) ou objeto { quality, ensureMin1200 }.
 * @returns {Promise<Blob>} Blob no formato image/jpeg.
 */
async function webpToJpg(blob, optionsOrQuality = 0.92) {
  const quality =
    typeof optionsOrQuality === 'number'
      ? optionsOrQuality
      : optionsOrQuality.quality ?? 0.92;
  const ensureMin1200 =
    typeof optionsOrQuality === 'object' && optionsOrQuality !== null
      ? Boolean(optionsOrQuality.ensureMin1200)
      : false;

  const bitmap = await createImageBitmap(blob);

  try {
    const layout = computeDrawLayout(bitmap.width, bitmap.height, ensureMin1200);

    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(layout.canvasWidth, layout.canvasHeight);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, layout.canvasWidth, layout.canvasHeight);
      ctx.drawImage(
        bitmap,
        layout.offsetX,
        layout.offsetY,
        layout.drawWidth,
        layout.drawHeight
      );
      return await canvas.convertToBlob({ type: 'image/jpeg', quality });
    }

    // Fallback para HTMLCanvasElement tradicional (no popup)
    const canvas = document.createElement('canvas');
    canvas.width = layout.canvasWidth;
    canvas.height = layout.canvasHeight;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, layout.canvasWidth, layout.canvasHeight);
    ctx.drawImage(
      bitmap,
      layout.offsetX,
      layout.offsetY,
      layout.drawWidth,
      layout.drawHeight
    );

    return await new Promise((resolve, reject) => {
      canvas.toBlob(
        (jpgBlob) => {
          if (jpgBlob) resolve(jpgBlob);
          else reject(new Error('Falha ao converter imagem para JPG no canvas.'));
        },
        'image/jpeg',
        quality
      );
    });
  } finally {
    if (typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}

/**
 * Baixa uma URL de imagem e retorna o Blob convertido em JPG.
 * @param {string} imageUrl - URL da imagem no CDN mlstatic.com.
 * @param {number|Object} [optionsOrQuality=0.92] - Qualidade do JPEG ou objeto { quality, ensureMin1200 }.
 * @returns {Promise<Blob>}
 */
async function fetchAndConvertToJpg(imageUrl, optionsOrQuality = 0.92) {
  const response = await fetch(imageUrl, { mode: 'cors' });
  if (!response.ok) {
    throw new Error(`Falha ao baixar a imagem (HTTP ${response.status}).`);
  }
  const sourceBlob = await response.blob();
  return await webpToJpg(sourceBlob, optionsOrQuality);
}
