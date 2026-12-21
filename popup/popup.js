/**
 * popup/popup.js
 * Controla a interface (Fase 1 + Fase 2):
 * - Detecta se a aba atual é de um anúncio do Mercado Livre
 * - Coleta título e imagens em alta resolução via content.js
 * - Permite marcar/desmarcar imagens com checkbox
 * - Opção persistente para garantir tamanho mínimo de 1200x1200 px (se a foto for menor)
 * - Botão "Salvar todas" e "Salvar selecionadas" com download em lote (máx. 3 simultâneas)
 * - Salva organizadamente em Downloads/ML-Imagens/<titulo-sanitizado>/01.jpg, 02.jpg...
 */

const statusBox = document.getElementById('status-box');
const productSection = document.getElementById('product-section');
const productTitleEl = document.getElementById('product-title');
const imageCountEl = document.getElementById('image-count');
const galleryGridEl = document.getElementById('gallery-grid');
const btnSelectAll = document.getElementById('btn-select-all');
const btnSelectNone = document.getElementById('btn-select-none');
const min1200Checkbox = document.getElementById('min-1200-checkbox');
const qualitySelect = document.getElementById('quality-select');
const progressWrapper = document.getElementById('progress-wrapper');
const progressFill = document.getElementById('progress-fill');
const progressText = document.getElementById('progress-text');
const btnSaveAll = document.getElementById('btn-save-all');
const btnSaveSelected = document.getElementById('btn-save-selected');
const videoSection = document.getElementById('video-section');
const videoListEl = document.getElementById('video-list');

let currentTitle = 'anuncio-mercado-livre';
let currentImages = [];
let currentVideos = [];
let currentListing = { title: '', description: '', specs: [] };

const promptTemplateEl = document.getElementById('prompt-template');
const btnResetTemplate = document.getElementById('btn-reset-template');
const btnSendGemini = document.getElementById('btn-send-gemini');
const btnSendClaude = document.getElementById('btn-send-claude');
const btnCopyPrompt = document.getElementById('btn-copy-prompt');

/**
 * Carrega o modelo de prompt salvo (ou o padrão de lib/prompt.js).
 */
async function loadPromptTemplate() {
  try {
    const saved = await chrome.storage.local.get({ promptTemplate: '' });
    promptTemplateEl.value = saved.promptTemplate || DEFAULT_PROMPT_TEMPLATE;
  } catch {
    promptTemplateEl.value = DEFAULT_PROMPT_TEMPLATE;
  }
}

/**
 * Salva o modelo editado. Se for igual ao padrão, guarda vazio para receber
 * futuras melhorias do modelo padrão automaticamente.
 */
function savePromptTemplate() {
  const value = promptTemplateEl.value;
  chrome.storage.local.set({
    promptTemplate: value.trim() === DEFAULT_PROMPT_TEMPLATE.trim() ? '' : value
  });
}

/**
 * Monta o prompt e copia para a área de transferência.
 * @returns {Promise<string>} O prompt montado.
 */
async function copyPromptToClipboard() {
  const prompt = buildPrompt(promptTemplateEl.value, currentListing);
  await navigator.clipboard.writeText(prompt);
  return prompt;
}

/**
 * Copia o prompt e abre a IA escolhida em uma nova aba.
 * - Claude: o texto já vai preenchido pelo link (?q=...).
 * - Gemini: não aceita texto pelo link; é só colar (Ctrl+V).
 */
async function sendPromptTo(target) {
  try {
    const prompt = await copyPromptToClipboard();
    const url =
      target === 'claude'
        ? `https://claude.ai/new?q=${encodeURIComponent(prompt)}`
        : 'https://gemini.google.com/app';
    await chrome.tabs.create({ url });
  } catch (err) {
    setStatus(
      `Não foi possível copiar o prompt. ${err && err.message ? err.message : ''}`,
      'error'
    );
  }
}
let selectedIndices = new Set();
let isDownloading = false;

/**
 * Carrega as preferências do usuário salvas no chrome.storage.local.
 */
async function loadUserSettings() {
  try {
    const saved = await chrome.storage.local.get({
      ensureMin1200: true,
      jpgQuality: '0.92'
    });
    min1200Checkbox.checked = Boolean(saved.ensureMin1200);
    if (saved.jpgQuality) {
      qualitySelect.value = String(saved.jpgQuality);
    }
  } catch {
    // Usa valores padrão do HTML se storage falhar
  }
}

/**
 * Salva as preferências do usuário no chrome.storage.local.
 */
function saveUserSettings() {
  chrome.storage.local.set({
    ensureMin1200: min1200Checkbox.checked,
    jpgQuality: qualitySelect.value
  });
}

/**
 * Atualiza a caixa de status com estilo informativo, erro ou sucesso.
 */
function setStatus(message, type = 'info') {
  statusBox.textContent = message;
  statusBox.className = `status status--${type}`;
  statusBox.classList.remove('hidden');
}

/**
 * Verifica se a URL pertence ao Mercado Livre Brasil.
 */
function isMercadoLivreUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.hostname.endsWith('mercadolivre.com.br');
  } catch {
    return false;
  }
}

/**
 * Atualiza os contadores e textos dos botões "Salvar todas" e "Salvar selecionadas".
 */
function updateActionButtons() {
  const total = currentImages.length;
  const selectedCount = selectedIndices.size;

  imageCountEl.textContent = `${selectedCount} de ${total} ${
    total === 1 ? 'selecionada' : 'selecionadas'
  }`;

  btnSaveAll.textContent = `Salvar todas (${total})`;
  btnSaveAll.disabled = isDownloading || total === 0;

  btnSaveSelected.textContent =
    selectedCount > 0
      ? `Salvar selecionadas (${selectedCount})`
      : 'Selecione ao menos 1 imagem';
  btnSaveSelected.disabled = isDownloading || selectedCount === 0;

  min1200Checkbox.disabled = isDownloading;
  qualitySelect.disabled = isDownloading;

  videoListEl.querySelectorAll('button').forEach((btn) => {
    btn.disabled = isDownloading;
  });
}

/**
 * Formata segundos como m:ss.
 */
function formatDuration(seconds) {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Renderiza a lista de vídeos do anúncio (se houver).
 */
function renderVideos() {
  videoListEl.innerHTML = '';
  videoSection.classList.toggle('hidden', currentVideos.length === 0);

  currentVideos.forEach((video) => {
    const item = document.createElement('div');
    item.className = 'video-item';

    const thumb = document.createElement('img');
    thumb.className = 'video-item__thumb';
    if (video.thumbUrl) thumb.src = video.thumbUrl;
    thumb.alt = `Vídeo ${video.index}`;

    const info = document.createElement('div');
    info.className = 'video-item__info';
    info.textContent = `Vídeo ${String(video.index).padStart(2, '0')}`;

    const meta = document.createElement('span');
    meta.className = 'video-item__meta';
    meta.textContent = video.duration ? `${formatDuration(video.duration)} · MP4` : 'MP4';
    info.appendChild(meta);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--primary video-item__btn';
    btn.textContent = 'Baixar vídeo';
    btn.disabled = isDownloading;
    btn.addEventListener('click', () => downloadVideo(video));

    item.appendChild(thumb);
    item.appendChild(info);
    item.appendChild(btn);
    videoListEl.appendChild(item);
  });
}

/**
 * Baixa um vídeo HLS do anúncio, junta os segmentos e salva na pasta do anúncio.
 */
async function downloadVideo(video) {
  if (isDownloading) return;
  isDownloading = true;
  renderGallery();

  setStatus(`Baixando vídeo ${video.index}...`, 'info');
  progressWrapper.classList.remove('hidden');

  try {
    const { blob, resolution, extension } = await downloadHlsVideo(video.url, (done, total) => {
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
      progressFill.style.width = `${pct}%`;
      progressText.textContent = `Vídeo: ${pct}%`;
    });

    const filename = buildVideoDownloadPath(currentTitle, video.index, extension);
    const blobUrl = URL.createObjectURL(blob);
    await chrome.downloads.download({
      url: blobUrl,
      filename,
      conflictAction: 'uniquify',
      saveAs: false
    });
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);

    const sizeMb = (blob.size / (1024 * 1024)).toFixed(1);
    setStatus(
      `Vídeo salvo em Downloads/${filename} (${resolution ? resolution + ', ' : ''}${sizeMb} MB)`,
      'success'
    );
  } catch (err) {
    console.error('Erro ao baixar vídeo:', err);
    setStatus(
      `Não foi possível baixar o vídeo. ${err && err.message ? err.message : ''}`,
      'error'
    );
  } finally {
    isDownloading = false;
    renderGallery();
  }
}

/**
 * Renderiza a grade de miniaturas com checkboxes.
 */
function renderGallery() {
  galleryGridEl.innerHTML = '';

  currentImages.forEach((img, idx) => {
    const isChecked = selectedIndices.has(idx);

    const card = document.createElement('div');
    card.className = `thumb-card ${
      isChecked ? 'thumb-card--selected' : 'thumb-card--unselected'
    }`;
    card.title = `Clique para marcar/desmarcar a imagem ${img.index}`;

    const badge = document.createElement('span');
    badge.className = 'thumb-card__badge';
    badge.textContent = String(img.index).padStart(2, '0');

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'thumb-card__checkbox';
    checkbox.checked = isChecked;
    checkbox.disabled = isDownloading;

    const imageEl = document.createElement('img');
    imageEl.className = 'thumb-card__img';
    imageEl.src = img.thumbUrl || img.url;
    imageEl.alt = img.alt || `Imagem ${img.index}`;

    card.appendChild(badge);
    card.appendChild(checkbox);
    card.appendChild(imageEl);

    const toggleSelection = () => {
      if (isDownloading) return;
      if (selectedIndices.has(idx)) {
        selectedIndices.delete(idx);
      } else {
        selectedIndices.add(idx);
      }
      renderGallery();
      updateActionButtons();
    };

    card.addEventListener('click', (e) => {
      if (e.target === checkbox) return;
      toggleSelection();
    });

    checkbox.addEventListener('change', toggleSelection);

    galleryGridEl.appendChild(card);
  });

  updateActionButtons();
}

/**
 * Atualiza a barra de progresso visual.
 */
function updateProgress(completed, total) {
  progressWrapper.classList.remove('hidden');
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  progressFill.style.width = `${pct}%`;
  progressText.textContent = `${completed} de ${total} ${
    total === 1 ? 'salva' : 'salvas'
  }`;
}

/**
 * Solicita os dados da página ao content.js.
 * Injeta content.js automaticamente se a aba já estava aberta antes de recarregar a extensão.
 */
async function requestProductImages(tabId) {
  try {
    return await chrome.tabs.sendMessage(tabId, { action: 'GET_PRODUCT_IMAGES' });
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js']
    });
    return await chrome.tabs.sendMessage(tabId, { action: 'GET_PRODUCT_IMAGES' });
  }
}

/**
 * Faz o download e conversão de uma lista de imagens com limite de concorrência (máx. 3 por vez)
 * para não travar o navegador.
 *
 * @param {Array} imagesToSave - Lista de objetos de imagem a salvar.
 */
async function downloadBatch(imagesToSave) {
  if (!imagesToSave.length || isDownloading) return;

  isDownloading = true;
  updateActionButtons();

  const quality = parseFloat(qualitySelect.value) || 0.92;
  const ensureMin1200 = min1200Checkbox.checked;
  const total = imagesToSave.length;
  const folderName = sanitizeFolderName(currentTitle);

  let completed = 0;
  let failed = 0;

  updateProgress(0, total);
  setStatus(`Convertendo e salvando ${total} ${total === 1 ? 'imagem' : 'imagens'}...`, 'info');

  const CONCURRENCY_LIMIT = 3;
  let cursor = 0;

  async function worker() {
    while (cursor < imagesToSave.length) {
      const currentIdx = cursor++;
      const imgItem = imagesToSave[currentIdx];
      const fileNumber = imgItem.index || currentIdx + 1;
      const filename = buildDownloadPath(currentTitle, fileNumber, currentImages.length);

      try {
        const jpgBlob = await fetchAndConvertToJpg(imgItem.url, {
          quality,
          ensureMin1200
        });
        const blobUrl = URL.createObjectURL(jpgBlob);

        await chrome.downloads.download({
          url: blobUrl,
          filename,
          conflictAction: 'uniquify',
          saveAs: false
        });

        setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
        completed++;
      } catch (err) {
        console.error(`Erro ao salvar imagem ${fileNumber}:`, err);
        failed++;
      }

      updateProgress(completed, total);
    }
  }

  const workers = Array.from(
    { length: Math.min(CONCURRENCY_LIMIT, imagesToSave.length) },
    () => worker()
  );

  await Promise.all(workers);

  isDownloading = false;
  renderGallery();

  if (failed === 0) {
    setStatus(
      `Pronto! ${completed} de ${total} salvas em Downloads/ML-Imagens/${folderName}/`,
      'success'
    );
  } else if (completed > 0) {
    setStatus(
      `${completed} de ${total} salvas em Downloads/ML-Imagens/${folderName}/ (${failed} ${
        failed === 1 ? 'falhou' : 'falharam'
      }).`,
      'info'
    );
  } else {
    setStatus('Não foi possível salvar as imagens. Tente novamente.', 'error');
  }
}

/**
 * Inicialização do popup.
 */
async function initPopup() {
  await loadUserSettings();
  await loadPromptTemplate();

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab || !isMercadoLivreUrl(tab.url)) {
      setStatus('Abra a página de um anúncio do Mercado Livre para capturar as imagens.', 'error');
      return;
    }

    const response = await requestProductImages(tab.id);

    if (!response || !response.ok) {
      setStatus(
        (response && response.error) || 'Não foi possível ler os dados desta página.',
        'error'
      );
      return;
    }

    const {
      isProductPage,
      title,
      images = [],
      videos = [],
      description = '',
      specs = []
    } = response.data;

    if (!isProductPage || (images.length === 0 && videos.length === 0)) {
      setStatus(
        'Nenhuma galeria de fotos encontrada nesta página. Abra um anúncio de produto do Mercado Livre.',
        'error'
      );
      return;
    }

    currentTitle = title || 'anuncio-mercado-livre';
    currentImages = images;
    currentVideos = videos;
    currentListing = { title: currentTitle, description, specs };
    selectedIndices = new Set(images.map((_, i) => i));

    productTitleEl.textContent = currentTitle;

    statusBox.classList.add('hidden');
    productSection.classList.remove('hidden');

    renderVideos();
    renderGallery();
  } catch (err) {
    setStatus(
      `Não foi possível acessar a página. Recarregue a aba do Mercado Livre e tente novamente. (${
        err && err.message ? err.message : 'Erro'
      })`,
      'error'
    );
  }
}

// Eventos dos controles e botões
min1200Checkbox.addEventListener('change', saveUserSettings);
qualitySelect.addEventListener('change', saveUserSettings);

promptTemplateEl.addEventListener('input', savePromptTemplate);

btnResetTemplate.addEventListener('click', () => {
  promptTemplateEl.value = DEFAULT_PROMPT_TEMPLATE;
  savePromptTemplate();
});

btnSendGemini.addEventListener('click', () => sendPromptTo('gemini'));
btnSendClaude.addEventListener('click', () => sendPromptTo('claude'));

btnCopyPrompt.addEventListener('click', async () => {
  try {
    await copyPromptToClipboard();
    setStatus('Prompt copiado! Cole na IA (Ctrl+V) junto com uma foto do produto.', 'success');
  } catch (err) {
    setStatus(
      `Não foi possível copiar o prompt. ${err && err.message ? err.message : ''}`,
      'error'
    );
  }
});

btnSaveAll.addEventListener('click', () => {
  downloadBatch(currentImages);
});

btnSaveSelected.addEventListener('click', () => {
  const chosen = currentImages.filter((_, idx) => selectedIndices.has(idx));
  downloadBatch(chosen);
});

btnSelectAll.addEventListener('click', () => {
  if (isDownloading) return;
  selectedIndices = new Set(currentImages.map((_, i) => i));
  renderGallery();
});

btnSelectNone.addEventListener('click', () => {
  if (isDownloading) return;
  selectedIndices.clear();
  renderGallery();
});

document.addEventListener('DOMContentLoaded', initPopup);
