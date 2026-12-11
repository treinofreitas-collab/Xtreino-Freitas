import {
  applyLogoBrush,
  hasTransparentEdgeBackground,
  hasUniformEdgeBackground,
  padImageDataToSquare,
  removeConnectedEdgeBackground,
} from './spec-logo-image-tools.mjs';

const HOURS = ['18', '19', '20', '21', '22', '23', '00', '01', '02'];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const MODO_LIGA_LETTERS = LETTERS.join('');
const FIRST_CODE = 902000034;
const AVATAR_CODES = [
  { selection: 'avatar:kelly', name: 'Kelly', code: '902000007' },
  { selection: 'avatar:maxim', name: 'Maxim', code: '902000030' },
  { selection: 'avatar:andrew', name: 'Andrew', code: '902000006' },
];
const STORAGE_ROOT = 'teams/modo-liga/logos/spec';
const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/+esm';
const BACKGROUND_MODEL = 'onnx-community/ormbg-ONNX';
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_DOWNLOAD_BATCH_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 2048;

let root;
let initialized = false;
let backgroundRemoverPromise;
let pendingLogo = null;
let selectedLogoFile = null;
let selectedSourcePreviewUrl = '';
let editHistory = [];
let activeStroke = null;
let brushMode = 'restore';
let specLogoExportsByHour = new Map();
let specZipLibraryPromise = null;

function codeForLetter(letter) {
  const index = LETTERS.indexOf(String(letter || '').toUpperCase());
  return index < 0 ? '' : String(FIRST_CODE + index);
}

function codeForSelection(selection) {
  const value = String(selection || '').trim();
  const letterCode = codeForLetter(value);
  if (letterCode) return letterCode;
  return AVATAR_CODES.find(avatar => avatar.selection === value)?.code || '';
}

function labelForSelection(selection) {
  const value = String(selection || '').trim();
  if (LETTERS.includes(value)) return `Letra ${value}`;
  const avatar = AVATAR_CODES.find(item => item.selection === value);
  return avatar ? `Avatar ${avatar.name}` : '';
}

function labelForCode(code) {
  const letter = letterForCode(code);
  if (letter) return `Letra ${letter}`;
  const avatar = AVATAR_CODES.find(item => item.code === String(code));
  return avatar ? `Avatar ${avatar.name}` : '';
}

function isValidSpecLogoCode(code) {
  const value = String(code || '');
  return Boolean(letterForCode(value) || AVATAR_CODES.some(avatar => avatar.code === value));
}

export function normalizeModoLigaSpecLetter(value) {
  const letter = String(value || '').trim().toUpperCase();
  return MODO_LIGA_LETTERS.includes(letter) ? letter : '';
}

export function normalizeModoLigaSpecSelection(value) {
  const letter = normalizeModoLigaSpecLetter(value);
  if (letter) return letter;
  const selection = String(value || '').trim().toLowerCase();
  return AVATAR_CODES.find(avatar => avatar.selection === selection)?.selection || '';
}

export function specLogoLabelForSelection(value) {
  return labelForSelection(normalizeModoLigaSpecSelection(value));
}

function letterForCode(code) {
  const index = Number(code) - FIRST_CODE;
  return Number.isInteger(index) && index >= 0 && index < LETTERS.length
    ? LETTERS[index]
    : '';
}

function selectedHour() {
  return root?.querySelector('#specLogoHour')?.value || HOURS[0];
}

function selectedLetter() {
  return root?.querySelector('#specLogoLetter')?.value || LETTERS[0];
}

function storagePath(hour, code) {
  return `${STORAGE_ROOT}/${hour}H/${code}.png`;
}

function setStatus(message, kind = 'info') {
  const status = root?.querySelector('#specLogoStatus');
  if (!status) return;
  const colors = {
    info: 'text-slate-600 bg-slate-50 border-slate-200',
    success: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    error: 'text-red-800 bg-red-50 border-red-200',
    warning: 'text-amber-800 bg-amber-50 border-amber-200',
  };
  status.className = `mt-4 rounded-lg border px-3 py-2 text-sm ${colors[kind] || colors.info}`;
  status.textContent = message;
  status.hidden = !message;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

export function getSpecLogoViewMode(role) {
  const normalizedRole = String(role || '').toLowerCase().trim();
  if (['ceo', 'gerente'].includes(normalizedRole)) return 'manage';
  if (normalizedRole === 'streamer') return 'download-only';
  if (['socio', 'sócio', 'operador'].includes(normalizedRole)) return 'view';
  return 'denied';
}

export function splitSpecLogoDownloadBatches(files, maxBytes = MAX_DOWNLOAD_BATCH_BYTES) {
  if (!Array.isArray(files) || !Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error('A lista de logos não pôde ser dividida em partes.');
  }
  const parts = [];
  let current = null;
  files.forEach((file, fileIndex) => {
    if (!isValidSpecLogoCode(file?.code)) {
      throw new Error('O servidor retornou um código de logo inválido.');
    }
    const knownSize = Number.isSafeInteger(file.totalBytes) && file.totalBytes >= 0;
    const totalBytes = knownSize ? file.totalBytes : maxBytes;
    if (current && (current.totalBytes + totalBytes > maxBytes || current.files.length >= 8)) {
      parts.push(current);
      current = null;
    }
    if (!current) {
      current = {
        files: [],
        startFileIndex: fileIndex,
        endFileIndex: fileIndex,
        totalBytes: 0,
      };
    }
    current.files.push(file);
    current.endFileIndex = fileIndex + 1;
    current.totalBytes += totalBytes;
  });
  if (current) parts.push(current);
  return parts;
}

function currentViewMode() {
  return getSpecLogoViewMode(window.adminRoleLower);
}

function canUpload() {
  return currentViewMode() === 'manage';
}

function isStreamer() {
  return currentViewMode() === 'download-only';
}

function canView() {
  const allowed = window._adminAllowedSections;
  return currentViewMode() !== 'denied'
    && (!Array.isArray(allowed) || allowed.includes('sectionSpecLogos'));
}

function ensureFirebaseAccess() {
  if (!canView()) throw new Error('Seu perfil não tem acesso às logos do SPEC.');
  if (!window.firebaseStorage || !window.firebaseAuth?.currentUser) {
    throw new Error('Entre novamente no painel para acessar as logos do SPEC.');
  }
}

function renderShell() {
  const hourOptions = HOURS.map(hour => `<option value="${hour}">${hour}H</option>`).join('');
  const letterOptions = `
    <optgroup label="Letras">
      ${LETTERS.map(letter => `<option value="${letter}">${letter}</option>`).join('')}
    </optgroup>
    <optgroup label="Avatares">
      ${AVATAR_CODES.map(avatar => `<option value="${avatar.selection}">${avatar.name}</option>`).join('')}
    </optgroup>
  `;
  const streamerMode = isStreamer();
  const uploadControls = canUpload()
    ? `
      <div class="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <h3 class="font-semibold text-slate-800">Cadastrar logo</h3>
        <p class="mt-1 text-xs text-slate-500">A imagem é preparada no navegador e só é enviada ao Firebase quando você salvar. Escolha remover o fundo ou manter a imagem original; o arquivo será PNG com o código numérico.</p>
        <div class="mt-4 grid gap-3 sm:grid-cols-3">
          <label class="text-xs font-semibold text-slate-600">Horário
            <select id="specLogoHour" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800">${hourOptions}</select>
          </label>
          <label class="text-xs font-semibold text-slate-600">Letra ou avatar
            <select id="specLogoLetter" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800">${letterOptions}</select>
          </label>
          <div class="text-xs font-semibold text-slate-600">Código SPEC
            <output id="specLogoCode" class="mt-1 flex min-h-10 items-center rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-800"></output>
          </div>
        </div>
        <div id="specLogoDropzone" class="mt-4 flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-white px-4 py-5 text-center transition-colors hover:border-teal-500">
          <div id="specLogoDropInstructions" class="flex flex-col items-center">
            <i class="fas fa-image text-xl text-teal-700" aria-hidden="true"></i>
            <span class="mt-2 text-sm font-semibold text-slate-800">Arraste a logo para esta área</span>
            <span class="mt-1 text-xs text-slate-500">ou selecione um arquivo PNG, JPG ou WebP • até 10 MB</span>
          </div>
          <div id="specLogoSourcePreview" class="mt-2 hidden items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2">
            <img id="specLogoSourcePreviewImage" class="h-40 w-40 rounded-md border border-slate-200 bg-white object-contain" alt="Prévia da logo selecionada">
            <span class="text-xs font-medium text-slate-600">Prévia da imagem selecionada</span>
          </div>
          <button id="specLogoChoose" type="button" class="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <i class="fas fa-folder-open mr-2" aria-hidden="true"></i>Escolher arquivo
          </button>
          <input id="specLogoFile" type="file" accept="image/png,image/jpeg,image/webp" class="hidden">
        </div>
        <div class="mt-4 grid gap-3 sm:grid-cols-2">
          <label class="text-xs font-semibold text-slate-600">Método
            <select id="specLogoMethod" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800">
              <option value="auto">Automático (recomendado)</option>
              <option value="edge">Fundo liso pelas bordas</option>
              <option value="ai">Fundo complexo com IA</option>
              <option value="original">Manter imagem original (sem remover fundo)</option>
            </select>
          </label>
          <label class="text-xs font-semibold text-slate-600">Tolerância do fundo liso
            <span class="mt-1 flex items-center gap-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5">
              <input id="specLogoTolerance" type="range" min="8" max="120" value="42" class="min-w-0 flex-1">
              <output id="specLogoToleranceValue" class="w-8 text-right font-mono text-sm">42</output>
            </span>
          </label>
        </div>
        <p class="mt-2 text-xs text-slate-500">O automático remove a cor uniforme que toca as bordas; se o fundo for variado, usa a IA. Você também pode manter a logo original, sem remover o fundo. A prévia e o PNG final ficam quadrados (1:1), com a arte centralizada e sem cortes.</p>
        <div id="specLogoPreview" class="mt-4 hidden">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="text-xs font-semibold text-slate-700">Prévia da logo</p>
            <span id="specLogoPreviewName" class="text-xs text-slate-500"></span>
          </div>
          <div class="mt-2 flex min-h-36 items-center justify-center rounded-lg border border-slate-200 p-4" style="background-color:#fff;background-image:linear-gradient(45deg,#e5e7eb 25%,transparent 25%),linear-gradient(-45deg,#e5e7eb 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e5e7eb 75%),linear-gradient(-45deg,transparent 75%,#e5e7eb 75%);background-size:20px 20px;background-position:0 0,0 10px,10px -10px,-10px 0">
              <canvas id="specLogoPreviewCanvas" aria-label="Prévia editável da logo" class="max-h-64 max-w-full touch-none object-contain" style="cursor:crosshair"></canvas>
          </div>
          <div id="specLogoEditControls" class="mt-3 flex flex-wrap items-center gap-2">
            <span class="mr-1 text-xs font-semibold text-slate-600">Retoque:</span>
            <button type="button" data-spec-brush-mode="restore" class="rounded-md border border-teal-700 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800">Restaurar</button>
            <button type="button" data-spec-brush-mode="erase" class="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">Apagar</button>
            <label class="flex items-center gap-2 text-xs text-slate-600">Pincel
              <input id="specLogoBrushSize" type="range" min="8" max="96" value="32" class="w-24">
            </label>
            <button id="specLogoUndo" type="button" disabled class="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40">Desfazer</button>
            <button id="specLogoResetEdits" type="button" class="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">Recomeçar retoque</button>
            <span class="text-xs text-slate-500">Pinte sobre a prévia para corrigir detalhes.</span>
          </div>
        </div>
        <div class="mt-4 flex flex-wrap gap-2">
          <button id="specLogoProcess" type="button" class="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50">
            <i class="fas fa-magic mr-2" aria-hidden="true"></i><span data-spec-process-label>Remover fundo e preparar PNG</span>
          </button>
          <button id="specLogoSave" type="button" disabled class="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50">
            <i class="fas fa-save mr-2" aria-hidden="true"></i>Salvar com código <span data-spec-code></span>
          </button>
        </div>
      </div>
    `
    : streamerMode ? '' : `
      <div class="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
        Seu perfil pode consultar e baixar as logos salvas. O cadastro, a substituição e a remoção ficam disponíveis para administradores.
      </div>
    `;
  const streamerDownloadControls = streamerMode
    ? `
      <div class="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <h3 class="font-semibold text-slate-800">Baixar logos para SPEC</h3>
        <p class="mt-1 text-xs text-slate-500">Baixe um único arquivo ZIP com todas as logos dentro da pasta do horário.</p>
        <div class="mt-4 flex flex-wrap items-end gap-3">
          <label class="min-w-40 text-xs font-semibold text-slate-600">Horário
            <select id="specLogoHourView" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800">${hourOptions}</select>
          </label>
          <button id="specLogoDownload" type="button" disabled class="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-50">
            <i class="fas fa-download mr-2" aria-hidden="true"></i>Baixar todas as logos
          </button>
        </div>
        <p class="mt-2 text-xs text-slate-500">O ZIP terá uma única pasta chamada LOGOS do horário, com todos os PNGs dentro.</p>
      </div>
    `
    : '';
  const logoListSection = streamerMode ? '' : `
    <div class="mt-6 border-t border-slate-200 pt-5">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 class="font-semibold text-slate-800">Logos cadastradas</h3>
          <p class="mt-1 text-xs text-slate-500">Os nomes exibidos e exportados são somente os códigos numéricos.</p>
        </div>
        <div class="flex flex-wrap items-end gap-2">
          ${canUpload() ? '' : `<label class="text-xs font-semibold text-slate-600">Horário`}
          ${canUpload() ? '' : `<select id="specLogoHourView" class="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800">${hourOptions}</select></label>`}
          <button id="specLogoRefresh" type="button" class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <i class="fas fa-sync-alt mr-1" aria-hidden="true"></i>Atualizar
          </button>
          ${canUpload() ? `
            <button id="specLogoClear" type="button" class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50" title="Apagar todas as logos do horário selecionado">
              <i class="fas fa-trash-alt mr-1" aria-hidden="true"></i>Limpar tudo
            </button>
          ` : ''}
          <button id="specLogoDownload" type="button" disabled class="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-50">
            <i class="fas fa-download mr-2" aria-hidden="true"></i>Baixar todas as logos
          </button>
        </div>
      </div>
      <p class="mt-2 text-xs text-slate-500">Será baixado um único ZIP com os PNGs juntos na pasta LOGOS do horário selecionado.</p>
      <p id="specLogoCount" class="mt-3 text-xs text-slate-500" aria-live="polite"></p>
      <div id="specLogoList" class="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <div class="rounded-lg border border-dashed border-slate-300 p-5 text-center text-sm text-slate-500">Carregando logos…</div>
      </div>
    </div>
  `;

  root.innerHTML = `
    <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div class="flex items-center gap-2">
            <span class="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 text-teal-700"><i class="fas fa-images" aria-hidden="true"></i></span>
            <h2 class="text-lg font-bold text-slate-900">LOGOS PARA SPEC</h2>
          </div>
          <p class="mt-2 max-w-3xl text-sm text-slate-600">${streamerMode
            ? 'Escolha o horário e baixe todas as logos para uma única pasta.'
            : 'Cadastre uma logo por horário e letra. O PNG mantém o código exato usado pelo SPEC; o fundo pode ser removido ou mantido como na imagem original.'}</p>
        </div>
      </div>
      ${uploadControls}
      ${streamerDownloadControls}
      <div id="specLogoStatus" class="mt-4 hidden" role="status" aria-live="polite"></div>
      ${logoListSection}
    </div>
  `;
}

function getHourForList() {
  const rawHour = root?.querySelector('#specLogoHour')?.value
    || root?.querySelector('#specLogoHourView')?.value
    || HOURS[0];
  const normalizedHour = String(rawHour).trim().toUpperCase().replace(/H$/, '');
  return HOURS.includes(normalizedHour) ? normalizedHour : '';
}

function updateCodeLabel() {
  const code = codeForSelection(selectedLetter());
  const output = root?.querySelector('#specLogoCode');
  const saveLabel = root?.querySelector('#specLogoSave [data-spec-code]');
  if (output) output.textContent = code;
  if (saveLabel) saveLabel.textContent = code;
  updateHourLabel();
  if (pendingLogo && (pendingLogo.hour !== selectedHour() || pendingLogo.selection !== selectedLetter())) {
    clearPendingPreview();
  }
}

function updateHourLabel() {
  const hourLabel = root?.querySelector('[data-spec-hour-label]');
  if (hourLabel) hourLabel.textContent = `${getHourForList()}H`;
}

function clearSourceFilePreview() {
  if (selectedSourcePreviewUrl) URL.revokeObjectURL(selectedSourcePreviewUrl);
  selectedSourcePreviewUrl = '';
  const preview = root?.querySelector('#specLogoSourcePreview');
  const image = root?.querySelector('#specLogoSourcePreviewImage');
  const instructions = root?.querySelector('#specLogoDropInstructions');
  if (image) image.removeAttribute('src');
  if (preview) {
    preview.classList.add('hidden');
    preview.classList.remove('flex');
  }
  if (instructions) instructions.classList.remove('hidden');
}

function showSourceFilePreview(file) {
  clearSourceFilePreview();
  selectedSourcePreviewUrl = URL.createObjectURL(file);
  const preview = root?.querySelector('#specLogoSourcePreview');
  const image = root?.querySelector('#specLogoSourcePreviewImage');
  const instructions = root?.querySelector('#specLogoDropInstructions');
  if (image) image.src = selectedSourcePreviewUrl;
  if (preview) {
    preview.classList.remove('hidden');
    preview.classList.add('flex');
  }
  if (instructions) instructions.classList.add('hidden');
}

function clearPendingPreview() {
  pendingLogo = null;
  editHistory = [];
  activeStroke = null;
  const preview = root?.querySelector('#specLogoPreview');
  const saveButton = root?.querySelector('#specLogoSave');
  const canvas = root?.querySelector('#specLogoPreviewCanvas');
  const undoButton = root?.querySelector('#specLogoUndo');
  if (preview) preview.classList.add('hidden');
  if (saveButton) saveButton.disabled = true;
  if (canvas) {
    canvas.width = 1;
    canvas.height = 1;
  }
  if (undoButton) undoButton.disabled = true;
}

function loadBackgroundRemover(onProgress = setStatus) {
  if (!backgroundRemoverPromise) {
    backgroundRemoverPromise = import(/* @vite-ignore */ TRANSFORMERS_URL)
      .then(({ pipeline }) => pipeline('background-removal', BACKGROUND_MODEL, {
        progress_callback: event => {
          if (event?.status === 'progress' && Number.isFinite(event.progress)) {
            const progress = event.progress <= 1 ? event.progress * 100 : event.progress;
            onProgress(`Preparando o removedor de fundo: ${Math.round(progress)}%. Na primeira utilização, o modelo pode demorar para baixar.`);
          } else if (event?.status === 'downloading') {
            onProgress('Baixando os arquivos do removedor de fundo. Isso acontece principalmente na primeira utilização.');
          }
        },
      }))
      .catch(error => {
        backgroundRemoverPromise = null;
        throw new Error(`Não foi possível carregar o removedor automático de fundo. Verifique a conexão e tente novamente. (${error?.message || 'erro ao carregar o modelo'})`);
      });
  }
  return backgroundRemoverPromise;
}

function cloneImageData(imageData) {
  return new ImageData(
    new Uint8ClampedArray(imageData.data),
    imageData.width,
    imageData.height,
  );
}

function canvasToBlob(canvas, type = 'image/png') {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('Não foi possível gerar o PNG.'))),
      type,
    );
  });
}

async function prepareSourceImage(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Não foi possível preparar a imagem original.');
    context.drawImage(bitmap, 0, 0, width, height);
    const sourceImageData = context.getImageData(0, 0, width, height);
    const modelBlob = await canvasToBlob(canvas);
    return {
      sourceImageData,
      modelInputUrl: URL.createObjectURL(modelBlob),
    };
  } finally {
    bitmap.close?.();
  }
}

function rawImageToImageData(rawImage) {
  const width = Number(rawImage?.width);
  const height = Number(rawImage?.height);
  const channels = Number(rawImage?.channels);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error('A IA retornou dimensões inválidas.');
  }
  if (![3, 4].includes(channels) || rawImage.data.length !== width * height * channels) {
    throw new Error('A IA retornou um formato de imagem não compatível.');
  }
  const imageData = new ImageData(width, height);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const sourceOffset = pixel * channels;
    const targetOffset = pixel * 4;
    imageData.data[targetOffset] = rawImage.data[sourceOffset];
    imageData.data[targetOffset + 1] = rawImage.data[sourceOffset + 1];
    imageData.data[targetOffset + 2] = rawImage.data[sourceOffset + 2];
    imageData.data[targetOffset + 3] = channels === 4 ? rawImage.data[sourceOffset + 3] : 255;
  }
  return imageData;
}

function resizeImageData(imageData, width, height) {
  if (imageData.width === width && imageData.height === height) return imageData;
  const sourceCanvas = document.createElement('canvas');
  sourceCanvas.width = imageData.width;
  sourceCanvas.height = imageData.height;
  sourceCanvas.getContext('2d').putImageData(imageData, 0, 0);
  const targetCanvas = document.createElement('canvas');
  targetCanvas.width = width;
  targetCanvas.height = height;
  const targetContext = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!targetContext) throw new Error('Não foi possível ajustar a prévia da IA.');
  targetContext.drawImage(sourceCanvas, 0, 0, width, height);
  return targetContext.getImageData(0, 0, width, height);
}

async function makeSpecLogoPng(file, onProgress = setStatus, { keepOriginalBackground = false } = {}) {
  if (keepOriginalBackground) {
    onProgress?.('Mantendo o fundo original e preparando o PNG para o SPEC…');
  }
  const prepared = await prepareSourceImage(file);
  try {
    const source = prepared.sourceImageData;
    let processed;
    let methodDescription;

    if (keepOriginalBackground) {
      processed = cloneImageData(source);
      methodDescription = 'fundo original mantido';
    } else if (hasTransparentEdgeBackground(source)) {
      processed = cloneImageData(source);
      methodDescription = 'logo já transparente';
    } else if (hasUniformEdgeBackground(source)) {
      const result = removeConnectedEdgeBackground(source, 42);
      if (!result.removedCount) {
        throw new Error('Não foi possível remover o fundo uniforme da logo.');
      }
      processed = new ImageData(result.data, result.width, result.height);
      methodDescription = 'fundo liso removido';
    } else {
      onProgress('Fundo complexo detectado. Carregando o removedor automático…');
      const remover = await loadBackgroundRemover(onProgress);
      const results = await remover([prepared.modelInputUrl]);
      if (!results?.[0]?.data) {
        throw new Error('O removedor automático não retornou uma imagem válida.');
      }
      processed = resizeImageData(
        rawImageToImageData(results[0]),
        source.width,
        source.height,
      );
      if (!hasTransparentEdgeBackground(processed)) {
        throw new Error('O removedor não deixou transparência nas bordas; a logo não foi salva.');
      }
      methodDescription = 'fundo complexo removido automaticamente';
    }

    const square = padImageDataToSquare(processed);
    const canvas = document.createElement('canvas');
    canvas.width = square.width;
    canvas.height = square.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Não foi possível preparar o PNG da logo.');
    context.putImageData(
      new ImageData(new Uint8ClampedArray(square.data), square.width, square.height),
      0,
      0,
    );
    return { blob: await canvasToBlob(canvas), methodDescription };
  } finally {
    URL.revokeObjectURL(prepared.modelInputUrl);
  }
}

function drawPreview(imageData) {
  const canvas = root?.querySelector('#specLogoPreviewCanvas');
  const context = canvas?.getContext('2d', { willReadFrequently: true });
  if (!canvas || !context) throw new Error('Não foi possível exibir a prévia editável.');
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  context.putImageData(imageData, 0, 0);
}

async function processSelectedLogo() {
  const file = selectedLogoFile || root?.querySelector('#specLogoFile')?.files?.[0];
  if (!file) {
    setStatus('Escolha ou arraste uma imagem antes de remover o fundo.', 'warning');
    return;
  }
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
    setStatus('Envie uma imagem PNG, JPG ou WebP.', 'error');
    return;
  }
  if (file.size > MAX_FILE_BYTES) {
    setStatus('A imagem ultrapassa o limite de 10 MB.', 'error');
    return;
  }

  const processButton = root.querySelector('#specLogoProcess');
  const saveButton = root.querySelector('#specLogoSave');
  const selected = {
    hour: selectedHour(),
    selection: selectedLetter(),
    label: labelForSelection(selectedLetter()),
    code: codeForSelection(selectedLetter()),
  };
  clearPendingPreview();
  if (processButton) processButton.disabled = true;
  if (saveButton) saveButton.disabled = true;

  let modelInputUrl = '';
  try {
    setStatus('Preparando a imagem para preservar a qualidade do emblema…');
    const prepared = await prepareSourceImage(file);
    modelInputUrl = prepared.modelInputUrl;
    const requestedMethod = root.querySelector('#specLogoMethod')?.value || 'auto';
    const keepOriginal = requestedMethod === 'original';
    const useEdgeColor = !keepOriginal && (requestedMethod === 'edge'
      || (requestedMethod === 'auto' && hasUniformEdgeBackground(prepared.sourceImageData)));
    let processedImageData = keepOriginal ? cloneImageData(prepared.sourceImageData) : null;
    let methodDescription = keepOriginal ? 'imagem original, sem remoção do fundo' : '';
    let completionMessage = keepOriginal
      ? 'Prévia da imagem original pronta. O fundo será mantido no PNG.'
      : '';
    let completionKind = keepOriginal ? 'info' : 'success';

    if (keepOriginal) {
      // Keep the uploaded artwork and background unchanged; saving still converts it to a numeric-code PNG.
    } else if (useEdgeColor) {
      const tolerance = Number(root.querySelector('#specLogoTolerance')?.value || 42);
      const result = removeConnectedEdgeBackground(prepared.sourceImageData, tolerance);
      processedImageData = new ImageData(result.data, result.width, result.height);
      methodDescription = 'remoção pela cor conectada às bordas';
      if (!result.removedCount) {
        if (hasTransparentEdgeBackground(prepared.sourceImageData)) {
          completionMessage = 'A imagem já tinha transparência nas bordas; mantive o emblema sem passar pela IA.';
        } else {
          completionMessage = 'Não encontrei uma cor uniforme nas bordas. Tente “Fundo complexo com IA” ou aumente a tolerância.';
          completionKind = 'warning';
        }
      }
      if (!completionMessage) completionMessage = 'Fundo conectado às bordas removido. Confira a prévia e retoque qualquer detalhe.';
    } else {
      if (requestedMethod === 'auto') {
        setStatus('Fundo variado detectado. Usando a IA para remover o fundo…');
      } else {
        setStatus('Carregando o removedor de fundo no navegador…');
      }
      const remover = await loadBackgroundRemover();
      const results = await remover([modelInputUrl]);
      const output = results?.[0];
      if (!output?.data) throw new Error('O removedor não retornou uma imagem válida.');
      processedImageData = resizeImageData(
        rawImageToImageData(output),
        prepared.sourceImageData.width,
        prepared.sourceImageData.height,
      );
      methodDescription = 'remoção por IA';
    }

    const squareSourceImageData = padImageDataToSquare(prepared.sourceImageData);
    const squareProcessedImageData = padImageDataToSquare(processedImageData);
    pendingLogo = {
      ...selected,
      sourceImageData: cloneImageData(squareSourceImageData),
      initialImageData: cloneImageData(squareProcessedImageData),
      imageData: cloneImageData(squareProcessedImageData),
      methodDescription,
      originalName: file.name,
    };
    editHistory = [];
    drawPreview(pendingLogo.imageData);
    const preview = root.querySelector('#specLogoPreview');
    const previewName = root.querySelector('#specLogoPreviewName');
    const undoButton = root.querySelector('#specLogoUndo');
    if (undoButton) undoButton.disabled = true;
    if (previewName) previewName.textContent = `${selected.hour}H • ${selected.label} • ${selected.code}.png • ${methodDescription}`;
    if (preview) preview.classList.remove('hidden');
    if (saveButton) saveButton.disabled = false;
    setStatus(completionMessage || `Prévia pronta por ${methodDescription}. Use Restaurar/Apagar para corrigir detalhes antes de salvar.`, completionKind);
  } catch (error) {
    setStatus(error?.message || 'Não foi possível preparar esta imagem.', 'error');
  } finally {
    if (modelInputUrl) URL.revokeObjectURL(modelInputUrl);
    if (processButton) processButton.disabled = false;
  }
}

function updateBrushModeButtons() {
  root?.querySelectorAll('[data-spec-brush-mode]').forEach(button => {
    const active = button.dataset.specBrushMode === brushMode;
    button.classList.toggle('border-teal-700', active);
    button.classList.toggle('bg-teal-50', active);
    button.classList.toggle('text-teal-800', active);
    button.classList.toggle('border-slate-300', !active);
    button.classList.toggle('bg-white', !active);
    button.classList.toggle('text-slate-700', !active);
  });
}

function brushPointFromEvent(event) {
  const canvas = root?.querySelector('#specLogoPreviewCanvas');
  const rect = canvas?.getBoundingClientRect();
  if (!canvas || !rect?.width || !rect?.height || !pendingLogo) return null;
  const x = Math.max(0, Math.min(
    pendingLogo.imageData.width - 1,
    ((event.clientX - rect.left) / rect.width) * pendingLogo.imageData.width,
  ));
  const y = Math.max(0, Math.min(
    pendingLogo.imageData.height - 1,
    ((event.clientY - rect.top) / rect.height) * pendingLogo.imageData.height,
  ));
  const diameter = Number(root.querySelector('#specLogoBrushSize')?.value || 32);
  const radius = (diameter / 2) * (pendingLogo.imageData.width / rect.width);
  return { x, y, radius };
}

function paintBrushPoint(point) {
  const canvas = root?.querySelector('#specLogoPreviewCanvas');
  const context = canvas?.getContext('2d');
  if (!canvas || !context || !pendingLogo) return null;
  const dirty = applyLogoBrush(
    pendingLogo.imageData,
    pendingLogo.sourceImageData,
    point.x,
    point.y,
    point.radius,
    brushMode,
  );
  context.putImageData(
    pendingLogo.imageData,
    0,
    0,
    dirty.dirtyX,
    dirty.dirtyY,
    dirty.dirtyWidth,
    dirty.dirtyHeight,
  );
  return dirty;
}

function mergeDirtyBounds(current, next) {
  if (!current) return next;
  const x = Math.min(current.dirtyX, next.dirtyX);
  const y = Math.min(current.dirtyY, next.dirtyY);
  const right = Math.max(
    current.dirtyX + current.dirtyWidth,
    next.dirtyX + next.dirtyWidth,
  );
  const bottom = Math.max(
    current.dirtyY + current.dirtyHeight,
    next.dirtyY + next.dirtyHeight,
  );
  return { dirtyX: x, dirtyY: y, dirtyWidth: right - x, dirtyHeight: bottom - y };
}

function startBrushStroke(event) {
  if (!pendingLogo?.imageData || event.button !== 0) return;
  event.preventDefault();
  const canvas = root.querySelector('#specLogoPreviewCanvas');
  const point = brushPointFromEvent(event);
  if (!point) return;
  activeStroke = {
    pointerId: event.pointerId,
    snapshot: cloneImageData(pendingLogo.imageData),
    lastPoint: point,
    changed: false,
  };
  canvas.setPointerCapture?.(event.pointerId);
  paintBrushPoint(point);
  activeStroke.changed = true;
}

function continueBrushStroke(event) {
  if (!activeStroke || activeStroke.pointerId !== event.pointerId || !pendingLogo) return;
  event.preventDefault();
  const next = brushPointFromEvent(event);
  if (!next) return;
  const previous = activeStroke.lastPoint;
  const distance = Math.hypot(next.x - previous.x, next.y - previous.y);
  const spacing = Math.max(1, next.radius * 0.4);
  const steps = Math.max(1, Math.ceil(distance / spacing));
  let dirtyBounds = null;
  for (let step = 1; step <= steps; step += 1) {
    const ratio = step / steps;
    const point = {
      x: previous.x + (next.x - previous.x) * ratio,
      y: previous.y + (next.y - previous.y) * ratio,
      radius: next.radius,
    };
    dirtyBounds = mergeDirtyBounds(dirtyBounds, applyLogoBrush(
      pendingLogo.imageData,
      pendingLogo.sourceImageData,
      point.x,
      point.y,
      point.radius,
      brushMode,
    ));
  }
  if (dirtyBounds) {
    const canvas = root.querySelector('#specLogoPreviewCanvas');
    canvas?.getContext('2d')?.putImageData(
      pendingLogo.imageData,
      0,
      0,
      dirtyBounds.dirtyX,
      dirtyBounds.dirtyY,
      dirtyBounds.dirtyWidth,
      dirtyBounds.dirtyHeight,
    );
    activeStroke.changed = true;
  }
  activeStroke.lastPoint = next;
}

function finishBrushStroke(event) {
  if (!activeStroke || (event && activeStroke.pointerId !== event.pointerId)) return;
  if (activeStroke.changed) {
    editHistory.push(activeStroke.snapshot);
    if (editHistory.length > 5) editHistory.shift();
    const undoButton = root.querySelector('#specLogoUndo');
    if (undoButton) undoButton.disabled = false;
  }
  activeStroke = null;
}

function undoBrushStroke() {
  if (!pendingLogo || !editHistory.length) return;
  pendingLogo.imageData = editHistory.pop();
  drawPreview(pendingLogo.imageData);
  const undoButton = root.querySelector('#specLogoUndo');
  if (undoButton) undoButton.disabled = !editHistory.length;
  setStatus('Último retoque desfeito.', 'info');
}

function resetBrushEdits() {
  if (!pendingLogo?.initialImageData) return;
  pendingLogo.imageData = cloneImageData(pendingLogo.initialImageData);
  editHistory = [];
  drawPreview(pendingLogo.imageData);
  const undoButton = root.querySelector('#specLogoUndo');
  if (undoButton) undoButton.disabled = true;
  setStatus('Retoques manuais removidos; prévia voltou ao resultado original do método escolhido.', 'info');
}

async function savePendingLogo() {
  if (!canUpload()) {
    setStatus('Seu perfil pode baixar as logos, mas não cadastrá-las.', 'error');
    return;
  }
  if (!pendingLogo?.imageData) {
    setStatus('Prepare e confira a prévia antes de salvar.', 'warning');
    return;
  }

  const { hour, label, code } = pendingLogo;
  const path = storagePath(hour, code);
  const button = root.querySelector('#specLogoSave');
  try {
    ensureFirebaseAccess();
    const canvas = root.querySelector('#specLogoPreviewCanvas');
    if (!canvas) throw new Error('A prévia não está disponível para salvar.');
    const blob = await canvasToBlob(canvas);
    const { ref, uploadBytes, getMetadata } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js');
    const target = ref(window.firebaseStorage, path);
    let exists = false;
    try {
      await getMetadata(target);
      exists = true;
    } catch (metadataError) {
      if (!['storage/object-not-found', 'storage/unauthorized'].includes(metadataError?.code)) {
        throw metadataError;
      }
    }
    if (exists && !window.confirm(`Já existe uma logo para ${label} às ${hour}H. Deseja substituí-la?`)) return;
    if (button) button.disabled = true;
    setStatus(`Salvando ${code}.png para ${hour}H…`);
    const uploaded = await uploadBytes(target, blob, {
      contentType: 'image/png',
      cacheControl: 'public,max-age=60',
    });
    if (!uploaded.ref?.fullPath) throw new Error('O Firebase não confirmou o caminho da logo enviada.');
    clearPendingPreview();
    const fileInput = root.querySelector('#specLogoFile');
    if (fileInput) fileInput.value = '';
    selectedLogoFile = null;
    clearSourceFilePreview();
    setStatus(`Logo salva para ${hour}H: ${code}.png (${labelForCode(code)}).`, 'success');
    await refreshLogoList(hour);
  } catch (error) {
    setStatus(error?.code === 'storage/unauthorized'
      ? 'O Firebase Storage recusou o envio. Confira se as regras permitem gravação autenticada em teams/modo-liga/logos/.'
      : error?.message || 'Não foi possível salvar esta logo.', 'error');
  } finally {
    if (button) button.disabled = !pendingLogo?.imageData;
  }
}

export async function saveRegistrationLogoToSpec(file, {
  hour,
  letter,
  registrationId,
  teamName,
  previousLetter,
  previousHour,
  onProgress,
} = {}) {
  if (!canUpload()) {
    throw new Error('Seu perfil não pode cadastrar logos para o SPEC.');
  }
  ensureFirebaseAccess();

  const normalizedHour = String(hour || '').trim().toUpperCase().replace(/H$/, '');
  const normalizedLetter = normalizeModoLigaSpecLetter(letter);
  if (!HOURS.includes(normalizedHour)) throw new Error('O horário da compra não é válido para o SPEC.');
  if (!normalizedLetter) throw new Error('Informe uma letra válida de A a Z.');
  if (!file || !/^image\/(png|jpeg|webp)$/i.test(file.type || '')) {
    throw new Error('A inscrição não tem uma logo original PNG, JPG ou WebP compatível.');
  }
  if (file.size > MAX_FILE_BYTES) throw new Error('A logo original ultrapassa o limite de 10 MB.');

  const code = codeForLetter(normalizedLetter);
  const path = storagePath(normalizedHour, code);
  const { ref, uploadBytes, getMetadata, deleteObject } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js');
  const target = ref(window.firebaseStorage, path);
  let existingMetadata = null;
  try {
    existingMetadata = await getMetadata(target);
  } catch (error) {
    if (error?.code !== 'storage/object-not-found') {
      throw new Error(error?.code === 'storage/unauthorized'
        ? 'O Firebase não permitiu verificar se já existe uma logo neste código.'
        : error?.message || 'Não foi possível verificar o código SPEC.');
    }
  }
  if (existingMetadata && !window.confirm(
    `Já existe uma logo para ${normalizedLetter} às ${normalizedHour}H. Deseja substituí-la?`,
  )) {
    return { cancelled: true, hour: normalizedHour, letter: normalizedLetter, code };
  }

  onProgress?.('Preparando a logo original para o SPEC…');
  const { blob, methodDescription } = await makeSpecLogoPng(file, onProgress, {
    keepOriginalBackground: true,
  });
  const uploaded = await uploadBytes(target, blob, {
    contentType: 'image/png',
    cacheControl: 'public,max-age=60',
    customMetadata: {
      source: 'modo-liga-registration',
      sourceRegistrationId: String(registrationId || '').slice(0, 128),
      teamName: String(teamName || '').slice(0, 100),
      letter: normalizedLetter,
      hour: normalizedHour,
      backgroundTreatment: methodDescription,
    },
  });
  if (!uploaded.ref?.fullPath) throw new Error('O Firebase não confirmou o salvamento da logo SPEC.');

  let removedOldMapping = false;
  const oldLetter = normalizeModoLigaSpecLetter(previousLetter);
  const oldHour = String(previousHour || normalizedHour).trim().toUpperCase().replace(/H$/, '');
  if (
    oldLetter &&
    (oldLetter !== normalizedLetter || oldHour !== normalizedHour) &&
    HOURS.includes(oldHour) &&
    registrationId
  ) {
    try {
      const oldTarget = ref(window.firebaseStorage, storagePath(oldHour, codeForLetter(oldLetter)));
      const oldMetadata = await getMetadata(oldTarget);
      if (oldMetadata.customMetadata?.sourceRegistrationId === String(registrationId)) {
        await deleteObject(oldTarget);
        removedOldMapping = true;
      }
    } catch {
      // A manually registered or inaccessible logo is kept; never delete an unverified file.
    }
  }

  return {
    cancelled: false,
    hour: normalizedHour,
    letter: normalizedLetter,
    code,
    methodDescription,
    removedOldMapping,
  };
}

export async function saveManualModoLigaLogoToSpec(file, {
  hour,
  selection,
  registrationId,
  teamName,
  previousSelection,
  allowReplaceOwnedLogo = false,
  onProgress,
} = {}) {
  if (!canUpload()) {
    throw new Error('Seu perfil não pode cadastrar logos para o SPEC.');
  }
  ensureFirebaseAccess();

  const normalizedHour = String(hour || '').trim().toUpperCase().replace(/H$/, '');
  const normalizedSelection = normalizeModoLigaSpecSelection(selection);
  if (!HOURS.includes(normalizedHour)) {
    throw new Error('O horário selecionado não é válido para as logos Modo Liga.');
  }
  if (!normalizedSelection) {
    throw new Error('Escolha uma letra ou avatar válido para o Modo Liga.');
  }
  const normalizedRegistrationId = String(registrationId || '').trim();
  if (!normalizedRegistrationId) {
    throw new Error('Não foi possível identificar a inscrição deste time.');
  }
  if (!file || !/^image\/(png|jpeg|webp)$/i.test(file.type || '')) {
    throw new Error('Envie a logo em PNG, JPG ou WebP.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('A logo do time ultrapassa o limite de 10 MB.');
  }

  const code = codeForSelection(normalizedSelection);
  const path = storagePath(normalizedHour, code);
  const { ref, uploadBytes, getMetadata, getDownloadURL } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js');
  const target = ref(window.firebaseStorage, path);
  const normalizedPreviousSelection = normalizeModoLigaSpecSelection(previousSelection);
  let replacedExistingOwnedFile = false;
  try {
    const existingMetadata = await getMetadata(target);
    const isOwnedReplacement = allowReplaceOwnedLogo
      && normalizedPreviousSelection === normalizedSelection
      && existingMetadata.customMetadata?.sourceRegistrationId === normalizedRegistrationId
      && ['modo-liga-registration', 'manual-modo-liga-admin'].includes(
        existingMetadata.customMetadata?.source || '',
      );
    if (!isOwnedReplacement) {
      throw new Error(`${labelForSelection(normalizedSelection)} já está ocupada em ${normalizedHour}H. Atualize as opções e escolha outra.`);
    }
    replacedExistingOwnedFile = true;
  } catch (error) {
    if (error?.code !== 'storage/object-not-found') {
      if (error?.code === 'storage/unauthorized') {
        throw new Error('O Firebase não permitiu verificar se esta opção SPEC está livre.');
      }
      throw error;
    }
  }

  onProgress?.('Preparando a logo para o código SPEC…');
  const { blob, methodDescription } = await makeSpecLogoPng(file, onProgress, {
    keepOriginalBackground: true,
  });
  const letter = normalizeModoLigaSpecLetter(normalizedSelection);
  const avatar = letter ? '' : normalizedSelection;
  const uploaded = await uploadBytes(target, blob, {
    contentType: 'image/png',
    cacheControl: 'public,max-age=60',
    customMetadata: {
      source: 'manual-modo-liga-admin',
      sourceRegistrationId: normalizedRegistrationId.slice(0, 128),
      teamName: String(teamName || '').slice(0, 100),
      selection: normalizedSelection,
      letter,
      avatar,
      hour: normalizedHour,
      backgroundTreatment: methodDescription,
    },
  });
  if (!uploaded.ref?.fullPath) {
    throw new Error('O Firebase não confirmou o salvamento da logo SPEC.');
  }

  return {
    cancelled: false,
    hour: normalizedHour,
    selection: normalizedSelection,
    letter,
    avatar,
    code,
    path,
    downloadUrl: await getDownloadURL(uploaded.ref),
    replacedExistingOwnedFile,
    methodDescription,
  };
}

export async function removeManualModoLigaLogoFromSpec({ hour, selection, registrationId } = {}) {
  if (!canUpload()) {
    throw new Error('Seu perfil não pode remover logos do SPEC.');
  }
  ensureFirebaseAccess();
  const normalizedHour = String(hour || '').trim().toUpperCase().replace(/H$/, '');
  const normalizedSelection = normalizeModoLigaSpecSelection(selection);
  const normalizedRegistrationId = String(registrationId || '').trim();
  if (!HOURS.includes(normalizedHour) || !normalizedSelection || !normalizedRegistrationId) {
    throw new Error('Não foi possível validar a logo SPEC para desfazer o cadastro.');
  }

  const { ref, getMetadata, deleteObject } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js');
  const target = ref(window.firebaseStorage, storagePath(normalizedHour, codeForSelection(normalizedSelection)));
  let metadata;
  try {
    metadata = await getMetadata(target);
  } catch (error) {
    if (error?.code === 'storage/object-not-found') return false;
    throw error;
  }
  if (
    metadata.customMetadata?.source !== 'manual-modo-liga-admin'
    || metadata.customMetadata?.sourceRegistrationId !== normalizedRegistrationId
  ) {
    return false;
  }
  await deleteObject(target);
  return true;
}

async function listLogos(hour) {
  ensureFirebaseAccess();
  const { ref, listAll, getDownloadURL } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js');
  const result = await listAll(ref(window.firebaseStorage, `${STORAGE_ROOT}/${hour}H`));
  const entries = result.items
    .map(item => {
      const match = item.name.match(/^(\d+)\.png$/i);
      const code = match?.[1] || '';
      const label = labelForCode(code);
      return label ? { item, code, label } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.label.localeCompare(b.label));
  return Promise.all(entries.map(async entry => ({
    ...entry,
    url: await getDownloadURL(entry.item),
  })));
}

export function getModoLigaSpecLogoItems(items) {
  return (Array.isArray(items) ? items : [])
    .map(item => {
      const match = String(item?.name || '').match(/^(\d+)\.png$/i);
      const code = match?.[1] || '';
      const letter = letterForCode(code);
      if (!letter || letter > 'O') return null;
      return { item, code, letter };
    })
    .filter(Boolean)
    .sort((first, second) => first.letter.localeCompare(second.letter));
}

export async function loadModoLigaSpecLogoCatalog(hour) {
  const selected = String(hour || '');
  if (!HOURS.includes(selected)) throw new Error('Selecione um horário válido para buscar as logos SPEC.');
  if (!window.firebaseStorage || !window.firebaseAuth?.currentUser) {
    throw new Error('Entre novamente no painel para carregar as logos SPEC.');
  }

  const { ref, listAll, getDownloadURL } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js');
  const result = await listAll(ref(window.firebaseStorage, `${STORAGE_ROOT}/${selected}H`));
  const entries = getModoLigaSpecLogoItems(result.items);
  const logos = await Promise.all(entries.map(async entry => ({
    code: entry.code,
    letter: entry.letter,
    logoUrl: await getDownloadURL(entry.item),
    source: 'spec',
  })));
  return new Map(logos.map(logo => [logo.code, logo]));
}

async function removeLogo(hour, code, button) {
  if (!canUpload()) {
    setStatus('A remoção de logos está disponível apenas para administradores.', 'error');
    return;
  }
  if (!window.confirm(`Remover a logo ${code}.png do horário ${hour}H? Esta ação não pode ser desfeita.`)) {
    return;
  }

  try {
    button.disabled = true;
    const user = window.firebaseAuth?.currentUser;
    if (!user) throw new Error('Entre novamente no painel para remover a logo.');
    const token = await user.getIdToken();
    const response = await fetch(
      `/api/spec-logos/${encodeURIComponent(hour)}/${encodeURIComponent(code)}?hour=${encodeURIComponent(hour)}&code=${encodeURIComponent(code)}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } },
    );
    let payload;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      throw new Error(payload?.error || `Não foi possível remover a logo (HTTP ${response.status}).`);
    }

    setStatus(`Logo ${code}.png removida do horário ${hour}H.`, 'success');
    await refreshLogoList(hour);
  } catch (error) {
    setStatus(error?.message || 'Não foi possível remover esta logo.', 'error');
  } finally {
    button.disabled = false;
  }
}

async function clearHourLogos() {
  const hour = getHourForList();
  if (!canUpload()) {
    setStatus('A limpeza de logos está disponível apenas para administradores.', 'error');
    return;
  }
  if (!window.confirm(`Apagar todas as logos de ${hour}H? Os outros horários não serão alterados. Esta ação não pode ser desfeita.`)) {
    return;
  }

  const button = root?.querySelector('#specLogoClear');
  const hourSelect = root?.querySelector('#specLogoHour, #specLogoHourView');
  const hourWasDisabled = hourSelect?.disabled ?? false;
  if (button) button.disabled = true;
  if (hourSelect) hourSelect.disabled = true;
  try {
    const user = window.firebaseAuth?.currentUser;
    if (!user) throw new Error('Entre novamente no painel para limpar as logos.');
    const token = await user.getIdToken();
    const response = await fetch(`/api/spec-logos/${encodeURIComponent(hour)}?hour=${encodeURIComponent(hour)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    let payload;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      throw new Error(payload?.error || `Não foi possível limpar as logos (HTTP ${response.status}).`);
    }

    const deletedCount = Number(payload?.deletedCount) || 0;
    setStatus(
      deletedCount
        ? `${deletedCount} logo(s) removida(s) do horário ${hour}H.`
        : `Não havia logos cadastradas para remover em ${hour}H.`,
      'success',
    );
    await refreshLogoList(hour);
  } catch (error) {
    setStatus(error?.message || 'Não foi possível limpar as logos deste horário.', 'error');
    await refreshLogoList(hour);
  } finally {
    if (button && root?.contains(button)) button.disabled = false;
    if (hourSelect && root?.contains(hourSelect)) hourSelect.disabled = hourWasDisabled;
  }
}

async function refreshLogoList(hour = getHourForList()) {
  const list = root?.querySelector('#specLogoList');
  const count = root?.querySelector('#specLogoCount');
  const downloadButton = root?.querySelector('#specLogoDownload');
  if (downloadButton) downloadButton.disabled = true;
  if (list) {
    list.innerHTML = '<div class="rounded-lg border border-dashed border-slate-300 p-5 text-center text-sm text-slate-500">Carregando logos…</div>';
  }
  try {
    const [manifest, entries] = await Promise.all([
      loadSpecLogoExportManifest(hour, true),
      list ? listLogos(hour) : Promise.resolve([]),
    ]);
    updateSpecLogoDownloadButton(hour, manifest);
    if (count) count.textContent = `${manifest.files.length} logo(s) cadastrada(s) para ${hour}H.`;
    if (!list && manifest.files.length) {
      setStatus(`${manifest.files.length} logo(s) disponíveis para baixar no horário ${hour}H.`, 'info');
    }
    if (!list) return manifest.files;
    if (!entries.length) {
      list.innerHTML = '<div class="rounded-lg border border-dashed border-slate-300 p-5 text-center text-sm text-slate-500 sm:col-span-2 lg:col-span-3">Ainda não há logos cadastradas para este horário.</div>';
      return entries;
    }
    list.innerHTML = entries.map(entry => `
      <div class="flex items-center gap-3 rounded-lg border border-slate-200 p-3">
        <div class="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200" style="background-color:#fff;background-image:linear-gradient(45deg,#e5e7eb 25%,transparent 25%),linear-gradient(-45deg,#e5e7eb 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e5e7eb 75%),linear-gradient(-45deg,transparent 75%,#e5e7eb 75%);background-size:12px 12px;background-position:0 0,0 6px,6px -6px,-6px 0">
          <img src="${escapeHtml(entry.url)}" alt="${escapeHtml(entry.label)}" class="h-full w-full object-contain">
        </div>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-slate-800">${escapeHtml(entry.label)}</p>
          <p class="font-mono text-xs text-slate-500">${entry.code}.png</p>
        </div>
        <div class="flex shrink-0 items-center gap-1.5">
          <a href="${escapeHtml(entry.url)}" download="${entry.code}.png" class="rounded-md border border-slate-300 px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50" aria-label="Baixar ${entry.code}.png" title="Baixar logo">
            <i class="fas fa-download" aria-hidden="true"></i>
          </a>
          ${canUpload() ? `
            <button type="button" data-spec-logo-delete data-hour="${escapeHtml(hour)}" data-code="${escapeHtml(entry.code)}" class="rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100" aria-label="Remover ${entry.code}.png" title="Remover logo">
              <i class="fas fa-trash-alt" aria-hidden="true"></i>
            </button>
          ` : ''}
        </div>
      </div>
    `).join('');
    if (downloadButton) downloadButton.disabled = false;
    return entries;
  } catch (error) {
    if (count) count.textContent = '';
    if (list) {
      list.innerHTML = `<div class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">${escapeHtml(error?.message || 'Não foi possível carregar as logos.')}</div>`;
    } else {
      setStatus(error?.message || 'Não foi possível carregar a lista de partes.', 'error');
    }
    return [];
  } finally {
    if (downloadButton && root?.contains(downloadButton)) {
      const manifest = specLogoExportsByHour.get(hour);
      downloadButton.disabled = !manifest?.batches?.length;
    }
  }
}

async function loadSpecLogoExportManifest(hour, forceRefresh = false) {
  if (!forceRefresh && specLogoExportsByHour.has(hour)) {
    return specLogoExportsByHour.get(hour);
  }
  const user = window.firebaseAuth?.currentUser;
  if (!user) throw new Error('Sua sessão expirou. Entre novamente no painel.');
  const token = await user.getIdToken();
  const url = new URL(`/api/spec-logos/${encodeURIComponent(hour)}/export`, window.location.origin);
  url.searchParams.set('hour', hour);
  url.searchParams.set('manifest', '1');
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    throw new Error(payload?.error || `Falha ao carregar as partes (HTTP ${response.status}).`);
  }
  if (!Array.isArray(payload?.files) || payload.totalFiles !== payload.files.length) {
    throw new Error('O servidor não retornou a lista de logos para dividir o download.');
  }
  const manifest = {
    files: payload.files,
    batches: splitSpecLogoDownloadBatches(payload.files),
  };
  specLogoExportsByHour.set(hour, manifest);
  return manifest;
}

async function ensureSpecZipLibrary() {
  if (window.JSZip) return window.JSZip;
  if (!specZipLibraryPromise) {
    specZipLibraryPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
      script.onload = () => {
        if (window.JSZip) resolve(window.JSZip);
        else reject(new Error('A biblioteca de compactação não foi carregada.'));
      };
      script.onerror = () => {
        specZipLibraryPromise = null;
        reject(new Error('Não foi possível carregar a biblioteca para montar o ZIP.'));
      };
      document.head.appendChild(script);
    });
  }
  return specZipLibraryPromise;
}

function updateSpecLogoDownloadButton(hour, manifest) {
  const downloadButton = root?.querySelector('#specLogoDownload');
  if (downloadButton) {
    downloadButton.disabled = !manifest?.batches?.length;
    downloadButton.innerHTML = '<i class="fas fa-download mr-2" aria-hidden="true"></i>Baixar todas as logos';
  }
  if (!manifest?.batches?.length) {
    setStatus(`Não há logos cadastradas para ${hour}H.`, 'warning');
  }
}

async function fetchSpecLogoBatchFiles(hour, token, part, batchIndex, batchCount) {
  const logoChunks = new Map();
  const expectedCodes = new Set(part.files.map(file => file.code));
  let cursor = { fileIndex: part.startFileIndex, offset: 0 };
  let downloadedBytes = 0;
  let complete = false;
  let requestCount = 0;

  while (!complete) {
    requestCount += 1;
    if (requestCount > 200) throw new Error(`O lote ${batchIndex + 1} recebeu blocos demais.`);
    const url = new URL(`/api/spec-logos/${encodeURIComponent(hour)}/export`, window.location.origin);
    url.searchParams.set('hour', hour);
    url.searchParams.set('fileIndex', String(cursor.fileIndex));
    url.searchParams.set('offset', String(cursor.offset));
    url.searchParams.set('endFileIndex', String(part.endFileIndex));
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    let payload;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      throw new Error(payload?.error || `Falha ao carregar o lote ${batchIndex + 1} (HTTP ${response.status}).`);
    }
    if (!Array.isArray(payload?.logos) || !payload?.next
      || !Number.isSafeInteger(payload.next.fileIndex)
      || !Number.isSafeInteger(payload.next.offset)
      || typeof payload.complete !== 'boolean') {
      throw new Error('O servidor retornou um bloco de logos em formato inválido.');
    }
    let receivedChunkBytes = 0;
    for (const logo of payload.logos) {
      if (!isValidSpecLogoCode(logo?.code)
        || !expectedCodes.has(logo.code)
        || !Number.isSafeInteger(logo.offset) || logo.offset < 0
        || !Number.isSafeInteger(logo.totalBytes) || logo.totalBytes < 1
        || typeof logo.base64 !== 'string'
        || !/^[A-Za-z0-9+/]+={0,2}$/.test(logo.base64)) {
        throw new Error('O servidor retornou uma logo inesperada ou em formato inválido.');
      }
      const binary = atob(logo.base64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      const entry = logoChunks.get(logo.code) || { chunks: [], bytes: 0, totalBytes: logo.totalBytes };
      if (entry.totalBytes !== logo.totalBytes || entry.bytes !== logo.offset) {
        throw new Error('O download recebeu blocos fora de ordem. Tente novamente.');
      }
      entry.chunks.push(bytes);
      entry.bytes += bytes.byteLength;
      logoChunks.set(logo.code, entry);
      receivedChunkBytes += bytes.byteLength;
    }
    downloadedBytes += receivedChunkBytes;
    const nextCursor = payload.next;
    const cursorAdvanced = nextCursor.fileIndex > cursor.fileIndex
      || (nextCursor.fileIndex === cursor.fileIndex && nextCursor.offset > cursor.offset);
    if (!payload.complete && !cursorAdvanced) {
      throw new Error('O download não conseguiu avançar. Tente novamente.');
    }
    if (nextCursor.fileIndex > part.endFileIndex) {
      throw new Error('O servidor ultrapassou o limite da parte selecionada.');
    }
    cursor = nextCursor;
    complete = payload.complete;
    if (!complete) {
      setStatus(`Baixando lote ${batchIndex + 1}/${batchCount}: ${logoChunks.size} logo(s), ${Math.round(downloadedBytes / 1024 / 1024)} MB…`, 'warning');
    }
  }

  if (logoChunks.size !== expectedCodes.size) {
    throw new Error('A lista de logos mudou durante o download. Atualize o horário e tente novamente.');
  }
  const files = [];
  for (const [code, entry] of logoChunks) {
    if (entry.bytes !== entry.totalBytes) {
      throw new Error(`A logo ${code}.png chegou incompleta. Tente novamente.`);
    }
    files.push({
      code,
      blob: new Blob(entry.chunks, { type: 'image/png' }),
    });
  }
  return files;
}

function triggerSpecArchiveDownload(blob, filename) {
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(downloadUrl), 60_000);
}

async function downloadAllSpecLogos() {
  const hour = getHourForList();
  if (!hour) {
    setStatus('Selecione um horário válido para baixar as logos.', 'error');
    return;
  }
  let manifest = specLogoExportsByHour.get(hour);
  if (!manifest) {
    try {
      manifest = await loadSpecLogoExportManifest(hour);
      updateSpecLogoDownloadButton(hour, manifest);
    } catch (error) {
      setStatus(error?.message || 'Não foi possível preparar o download.', 'error');
      return;
    }
  }
  if (!manifest.batches.length) {
    setStatus(`Não há logos cadastradas para ${hour}H.`, 'warning');
    return;
  }
  const button = root?.querySelector('#specLogoDownload');
  if (button) {
    button.disabled = true;
    button.innerHTML = '<i class="fas fa-spinner fa-spin mr-2" aria-hidden="true"></i>Preparando ZIP…';
  }
  try {
    const user = window.firebaseAuth?.currentUser;
    if (!user) throw new Error('Sua sessão expirou. Entre novamente no painel.');
    const [token, JSZip] = await Promise.all([
      user.getIdToken(),
      ensureSpecZipLibrary(),
    ]);
    const archive = new JSZip();
    const folder = archive.folder(`LOGOS ${hour}H`);
    if (!folder) throw new Error('Não foi possível criar a pasta dentro do arquivo ZIP.');
    let savedLogos = 0;
    for (let batchIndex = 0; batchIndex < manifest.batches.length; batchIndex += 1) {
      const batch = manifest.batches[batchIndex];
      setStatus(`Baixando lote ${batchIndex + 1}/${manifest.batches.length}…`, 'warning');
      const files = await fetchSpecLogoBatchFiles(
        hour,
        token,
        batch,
        batchIndex,
        manifest.batches.length,
      );
      for (const file of files) {
        folder.file(`${file.code}.png`, file.blob, { binary: true });
        savedLogos += 1;
      }
      setStatus(`${savedLogos}/${manifest.files.length} logos adicionadas à pasta única do ZIP.`, 'warning');
      files.length = 0;
    }
    setStatus('Compactando tudo em um único arquivo…', 'warning');
    const zipBlob = await archive.generateAsync(
      { type: 'blob', compression: 'STORE' },
      metadata => setStatus(`Montando o arquivo ZIP: ${Math.round(metadata.percent)}%…`, 'warning'),
    );
    triggerSpecArchiveDownload(zipBlob, `LOGOS ${hour}H.zip`);
    setStatus(`Download iniciado: um único ZIP com ${savedLogos} PNG(s) dentro da pasta LOGOS ${hour}H.`, 'success');
  } catch (error) {
    setStatus(error?.message || 'Não foi possível baixar todas as logos.', 'error');
  } finally {
    if (button) {
      updateSpecLogoDownloadButton(hour, manifest);
    }
  }
}

function attachEvents() {
  const hourSelect = root.querySelector('#specLogoHour');
  const letterSelect = root.querySelector('#specLogoLetter');
  const viewHourSelect = root.querySelector('#specLogoHourView');
  const fileInput = root.querySelector('#specLogoFile');
  const chooseButton = root.querySelector('#specLogoChoose');
  const dropzone = root.querySelector('#specLogoDropzone');
  const methodSelect = root.querySelector('#specLogoMethod');
  const toleranceInput = root.querySelector('#specLogoTolerance');
  const toleranceValue = root.querySelector('#specLogoToleranceValue');
  const previewCanvas = root.querySelector('#specLogoPreviewCanvas');

  const selectFile = file => {
    if (!file) return;
    selectedLogoFile = null;
    clearPendingPreview();
    clearSourceFilePreview();
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
      setStatus('Envie uma imagem PNG, JPG ou WebP.', 'error');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setStatus('A imagem ultrapassa o limite de 10 MB.', 'error');
      return;
    }
    selectedLogoFile = file;
    showSourceFilePreview(file);
    setStatus('Imagem selecionada. Confira a prévia, escolha o método e clique em “Preparar PNG” para continuar.', 'info');
  };
  const updateMethodControls = () => {
    if (toleranceValue && toleranceInput) toleranceValue.textContent = toleranceInput.value;
    const selectedMethod = methodSelect?.value;
    if (toleranceInput) toleranceInput.disabled = selectedMethod === 'ai' || selectedMethod === 'original';
    const processLabel = root.querySelector('[data-spec-process-label]');
    if (processLabel) {
      processLabel.textContent = selectedMethod === 'original'
        ? 'Usar logo original e preparar PNG'
        : 'Remover fundo e preparar PNG';
    }
  };

  hourSelect?.addEventListener('change', () => {
    updateCodeLabel();
    clearPendingPreview();
    refreshLogoList(hourSelect.value);
  });
  letterSelect?.addEventListener('change', updateCodeLabel);
  methodSelect?.addEventListener('change', updateMethodControls);
  toleranceInput?.addEventListener('input', updateMethodControls);
  viewHourSelect?.addEventListener('change', () => {
    updateHourLabel();
    refreshLogoList(viewHourSelect.value);
  });
  fileInput?.addEventListener('change', () => selectFile(fileInput.files?.[0]));
  chooseButton?.addEventListener('click', () => {
    if (fileInput) fileInput.value = '';
    fileInput?.click();
  });
  dropzone?.addEventListener('dragover', event => {
    event.preventDefault();
    dropzone.classList.add('border-teal-600', 'bg-teal-50');
  });
  dropzone?.addEventListener('dragleave', event => {
    if (!dropzone.contains(event.relatedTarget)) {
      dropzone.classList.remove('border-teal-600', 'bg-teal-50');
    }
  });
  dropzone?.addEventListener('drop', event => {
    event.preventDefault();
    dropzone.classList.remove('border-teal-600', 'bg-teal-50');
    const file = Array.from(event.dataTransfer?.files || [])
      .find(item => /^image\/(png|jpeg|webp)$/i.test(item.type));
    if (!file) {
      setStatus('Arraste um arquivo PNG, JPG ou WebP.', 'error');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setStatus('A imagem ultrapassa o limite de 10 MB.', 'error');
      return;
    }
    if (fileInput) fileInput.value = '';
    selectFile(file);
  });
  dropzone?.addEventListener('dragend', () => {
    dropzone.classList.remove('border-teal-600', 'bg-teal-50');
  });
  previewCanvas?.addEventListener('pointerdown', startBrushStroke);
  previewCanvas?.addEventListener('pointermove', continueBrushStroke);
  previewCanvas?.addEventListener('pointerup', finishBrushStroke);
  previewCanvas?.addEventListener('pointercancel', finishBrushStroke);
  root.querySelectorAll('[data-spec-brush-mode]').forEach(button => {
    button.addEventListener('click', () => {
      brushMode = button.dataset.specBrushMode;
      updateBrushModeButtons();
    });
  });
  root.querySelector('#specLogoUndo')?.addEventListener('click', undoBrushStroke);
  root.querySelector('#specLogoResetEdits')?.addEventListener('click', resetBrushEdits);
  root.querySelector('#specLogoProcess')?.addEventListener('click', processSelectedLogo);
  root.querySelector('#specLogoSave')?.addEventListener('click', savePendingLogo);
  root.querySelector('#specLogoRefresh')?.addEventListener('click', () => refreshLogoList());
  root.querySelector('#specLogoClear')?.addEventListener('click', clearHourLogos);
   root.querySelector('#specLogoDownload')?.addEventListener('click', downloadAllSpecLogos);
  root.querySelector('#specLogoList')?.addEventListener('click', event => {
    const button = event.target?.closest?.('[data-spec-logo-delete]');
    if (!button) return;
    removeLogo(button.dataset.hour, button.dataset.code, button);
  });
  updateMethodControls();
  updateBrushModeButtons();
}

export async function openSpecLogosAdmin() {
  root = document.getElementById('specLogosRoot');
  if (!root) return;
  if (!canView()) {
    root.innerHTML = '<div class="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Seu perfil não tem acesso a esta área.</div>';
    return;
  }
  const viewMode = currentViewMode();
  if (!initialized || root.dataset.specLogoViewMode !== viewMode) {
    clearPendingPreview();
    selectedLogoFile = null;
    clearSourceFilePreview();
    root.dataset.specLogoViewMode = viewMode;
    renderShell();
    attachEvents();
    updateCodeLabel();
    initialized = true;
  }
  await refreshLogoList();
}

export const specLogoCodeForLetter = codeForLetter;
export const specLogoCodeForSelection = codeForSelection;
export { isValidSpecLogoCode };
export const specLogoLetterForCode = letterForCode;
export const specLogoStoragePath = storagePath;
export const SPEC_LOGO_HOURS = HOURS;
