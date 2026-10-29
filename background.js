/**
 * background.js
 * Service Worker da extensão (Manifest V3).
 * Pode ser usado para orquestrar downloads em segundo plano.
 */

importScripts('lib/convert.js');

/**
 * Converte um Blob para Data URL (necessário no Service Worker, onde URL.createObjectURL não está disponível).
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Erro ao ler Blob convertido.'));
    reader.readAsDataURL(blob);
  });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message && message.action === 'DOWNLOAD_SINGLE_JPG') {
    const { url, filename, quality = 0.92 } = message;

    (async () => {
      try {
        const jpgBlob = await fetchAndConvertToJpg(url, quality);
        const dataUrl = await blobToDataUrl(jpgBlob);

        const downloadId = await chrome.downloads.download({
          url: dataUrl,
          filename: filename || 'imagem-ml-01.jpg',
          saveAs: false
        });

        sendResponse({ ok: true, downloadId });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err && err.message ? err.message : 'Erro ao converter ou salvar imagem.'
        });
      }
    })();

    return true; // mantém o canal de mensagem aberto para resposta assíncrona
  }
});

