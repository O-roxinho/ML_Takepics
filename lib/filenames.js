/**
 * lib/filenames.js
 * Sanitização de nomes de pastas e numeração padronizada para os arquivos JPG.
 */

/**
 * Converte o título do anúncio em um nome de pasta seguro para Windows/macOS/Linux:
 * - Remove acentos (opcionalmente mantendo leitura limpa) ou caracteres especiais
 * - Remove caracteres proibidos em sistemas de arquivos: / \ : * ? " < > | e controles
 * - Troca espaços por hífen (-)
 * - Limita a ~80 caracteres sem cortar hífens nas pontas
 *
 * @param {string} rawTitle - Título original do anúncio.
 * @returns {string} Nome de pasta sanitizado.
 */
function sanitizeFolderName(rawTitle) {
  if (!rawTitle || typeof rawTitle !== 'string') {
    return 'anuncio-mercado-livre';
  }

  const cleaned = rawTitle
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove diacríticos para evitar problemas em qualquer SO
    .replace(/[/\\:*?"<>|\x00-\x1F]/g, ' ') // remove caracteres proibidos em nomes de arquivo/pasta
    .replace(/[^\w\s-]/g, ' ') // mantém letras, números, espaços e hífens
    .trim()
    .replace(/\s+/g, '-') // espaços viram "-"
    .replace(/-+/g, '-') // evita múltiplos hífens seguidos
    .toLowerCase()
    .slice(0, 80)
    .replace(/^-+|-+$/g, '');

  return cleaned || 'anuncio-mercado-livre';
}

/**
 * Formata o número da imagem com zero à esquerda (ex.: 1 -> "01.jpg").
 * @param {number} index - Número da imagem (1-based).
 * @param {number} [total=10] - Total de imagens para definir quantidade de dígitos (mínimo 2).
 * @returns {string}
 */
function formatImageFilename(index, total = 10) {
  const digits = Math.max(2, String(total).length);
  return `${String(index).padStart(digits, '0')}.jpg`;
}

/**
 * Monta o caminho relativo dentro da pasta Downloads do navegador.
 * Ex.: "ML-Imagens/amend-gold-black-shampoo-condicionador/01.jpg"
 *
 * @param {string} productTitle - Título original do anúncio.
 * @param {number} imageNumber - Índice 1-based da imagem.
 * @param {number} [totalImages=10] - Total de imagens do lote.
 * @returns {string}
 */
function buildDownloadPath(productTitle, imageNumber, totalImages = 10) {
  const folder = sanitizeFolderName(productTitle);
  const file = formatImageFilename(imageNumber, totalImages);
  return `ML-Imagens/${folder}/${file}`;
}

/**
 * Caminho do vídeo na mesma pasta das imagens.
 * Ex.: "ML-Imagens/suporte-placa-de-video/video-01.mp4"
 *
 * @param {string} productTitle - Título original do anúncio.
 * @param {number} videoNumber - Índice 1-based do vídeo.
 * @param {string} [extension='mp4'] - Extensão do arquivo.
 * @returns {string}
 */
function buildVideoDownloadPath(productTitle, videoNumber, extension = 'mp4') {
  const folder = sanitizeFolderName(productTitle);
  return `ML-Imagens/${folder}/video-${String(videoNumber).padStart(2, '0')}.${extension}`;
}

