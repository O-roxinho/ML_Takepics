/**
 * lib/convert.js
 * Converte um Blob de imagem (WebP/PNG/JPG) para um Blob JPEG com fundo branco.
 * Funciona tanto no popup (window) quanto no service worker (OffscreenCanvas).
 */

/**
 * Converte um Blob de imagem para JPEG preenchendo transparência com branco (#ffffff).
 * @param {Blob} blob - Blob original da imagem baixada.
 * @param {number} [quality=0.92] - Qualidade do JPEG entre 0 e 1.
 * @returns {Promise<Blob>} Blob no formato image/jpeg.
 */
async function webpToJpg(blob, quality = 0.92) {
  const bitmap = await createImageBitmap(blob);

  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0);
      return await canvas.convertToBlob({ type: 'image/jpeg', quality });
    }

    // Fallback para HTMLCanvasElement tradicional (no popup)
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);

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
 * @param {number} [quality=0.92] - Qualidade do JPEG.
 * @returns {Promise<Blob>}
 */
async function fetchAndConvertToJpg(imageUrl, quality = 0.92) {
  const response = await fetch(imageUrl, { mode: 'cors' });
  if (!response.ok) {
    throw new Error(`Falha ao baixar a imagem (HTTP ${response.status}).`);
  }
  const sourceBlob = await response.blob();
  return await webpToJpg(sourceBlob, quality);
}

