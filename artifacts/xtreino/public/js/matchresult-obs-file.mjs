const DATABASE_NAME = 'freitas-matchresult-obs-file';
const STORE_NAME = 'files';

export const MATCHRESULT_OBS_TARGETS = Object.freeze({
  liveTable: 'live-table',
  mvp: 'mvp',
  postDrop1P1: 'post-drop-1-p1',
  postDrop1P2: 'post-drop-1-p2',
  postDrop2P1: 'post-drop-2-p1',
  postDrop2P2: 'post-drop-2-p2',
});

export function isMatchResultObsFilePickerBlockedByFrame() {
  if (typeof window === 'undefined') return false;
  try {
    return window.top !== window.self;
  } catch {
    return true;
  }
}

export function isMatchResultObsFilePickerFrameError(error) {
  const message = `${error?.name || ''} ${error?.message || ''}`;
  return /showopenfilepicker/i.test(message) &&
    /cross[\s-]*origin|sub[\s-]*frames?/i.test(message);
}

const FILE_TYPES = Object.freeze({
  [MATCHRESULT_OBS_TARGETS.liveTable]: {
    description: 'Tabela geral formato live (JPEG)',
    mime: 'image/jpeg',
    extensions: ['.jpg', '.jpeg'],
  },
  [MATCHRESULT_OBS_TARGETS.mvp]: {
    description: 'Banner MVP (JPEG)',
    mime: 'image/jpeg',
    extensions: ['.jpg', '.jpeg'],
  },
  [MATCHRESULT_OBS_TARGETS.postDrop1P1]: {
    description: 'Pós-queda 1 P1 (PNG)',
    mime: 'image/png',
    extensions: ['.png'],
  },
  [MATCHRESULT_OBS_TARGETS.postDrop1P2]: {
    description: 'Pós-queda 1 P2 (PNG)',
    mime: 'image/png',
    extensions: ['.png'],
  },
  [MATCHRESULT_OBS_TARGETS.postDrop2P1]: {
    description: 'Pós-queda 2 P1 (PNG)',
    mime: 'image/png',
    extensions: ['.png'],
  },
  [MATCHRESULT_OBS_TARGETS.postDrop2P2]: {
    description: 'Pós-queda 2 P2 (PNG)',
    mime: 'image/png',
    extensions: ['.png'],
  },
});

export function supportsMatchResultObsFileAccess() {
  return typeof window !== 'undefined' &&
    typeof window.showOpenFilePicker === 'function' &&
    typeof indexedDB !== 'undefined' &&
    !isMatchResultObsFilePickerBlockedByFrame();
}

function openDatabase() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('Este navegador não permite guardar a autorização do arquivo.'));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Não foi possível abrir o armazenamento local.'));
    request.onblocked = () => reject(new Error('Feche outra aba do painel e tente novamente.'));
  });
}

async function useFileHandleStore(mode, action) {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode);
      const request = action(transaction.objectStore(STORE_NAME));
      let result;
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(request.error || new Error('Não foi possível acessar o arquivo salvo.'));
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error || new Error('Não foi possível salvar o arquivo selecionado.'));
      transaction.onabort = () => reject(transaction.error || new Error('A gravação do arquivo foi cancelada.'));
    });
  } finally {
    database.close();
  }
}

export async function getSavedMatchResultObsFileHandle(targetKey) {
  getFileType(targetKey);
  return useFileHandleStore('readonly', store => store.get(targetKey));
}

export async function requestMatchResultObsFileWritePermission(handle, requestImmediately = false) {
  const options = { mode: 'readwrite' };
  if (requestImmediately) {
    if (typeof handle?.requestPermission !== 'function') {
      throw new Error('O navegador não permite gravar neste arquivo. Escolha outro arquivo.');
    }
    const permission = await handle.requestPermission(options);
    if (permission !== 'granted') {
      throw new Error('A gravação não foi autorizada. Autorize o acesso ao arquivo e tente novamente.');
    }
    return;
  }
  const current = typeof handle.queryPermission === 'function'
    ? await handle.queryPermission(options)
    : 'prompt';
  if (current === 'granted') return;
  if (typeof handle.requestPermission !== 'function') {
    throw new Error('O navegador não permite gravar neste arquivo. Escolha outro arquivo JPG.');
  }
  const permission = await handle.requestPermission(options);
  if (permission !== 'granted') {
    throw new Error('A gravação não foi autorizada. Autorize o acesso ao arquivo e tente novamente.');
  }
}

function getFileType(targetKey) {
  const type = FILE_TYPES[targetKey];
  if (!type) throw new Error('Destino de arquivo do OBS inválido.');
  return type;
}

function validateImageHandle(targetKey, handle) {
  const type = getFileType(targetKey);
  const name = String(handle?.name || '').toLowerCase();
  if (!handle || !type.extensions.some(extension => name.endsWith(extension))) {
    throw new Error(`Selecione um arquivo ${type.extensions.join(' ou ')} para ${type.description}.`);
  }
}

async function ensureTargetFileIsUnique(targetKey, handle) {
  for (const otherKey of Object.values(MATCHRESULT_OBS_TARGETS)) {
    if (otherKey === targetKey) continue;
    const otherHandle = await getSavedMatchResultObsFileHandle(otherKey);
    if (
      otherHandle &&
      typeof handle.isSameEntry === 'function' &&
      await handle.isSameEntry(otherHandle)
    ) {
      throw new Error(`Este arquivo já está vinculado a ${FILE_TYPES[otherKey].description}. Escolha um arquivo diferente.`);
    }
  }
}

export async function selectMatchResultObsFile(targetKey) {
  if (isMatchResultObsFilePickerBlockedByFrame()) {
    throw new Error('O Preview incorporado bloqueia a seleção de arquivos. Abra o painel em uma aba normal do navegador.');
  }
  if (!supportsMatchResultObsFileAccess()) {
    throw new Error('A gravação direta exige Chrome ou Edge atualizado. Os botões de download continuam disponíveis.');
  }
  const type = getFileType(targetKey);
  const [handle] = await window.showOpenFilePicker({
    id: `freitas-matchresult-${targetKey}`,
    multiple: false,
    excludeAcceptAllOption: true,
    types: [{
      description: type.description,
      accept: { [type.mime]: type.extensions },
    }],
  });
  validateImageHandle(targetKey, handle);
  await requestMatchResultObsFileWritePermission(handle, true);
  await ensureTargetFileIsUnique(targetKey, handle);
  await useFileHandleStore('readwrite', store => store.put(handle, targetKey));
  return handle;
}

export async function writeMatchResultObsFile(targetKey, handle, blob) {
  const type = getFileType(targetKey);
  validateImageHandle(targetKey, handle);
  if (!(blob instanceof Blob) || blob.type !== type.mime || blob.size === 0) {
    throw new Error(`A imagem para ${type.description} não foi gerada corretamente.`);
  }
  await requestMatchResultObsFileWritePermission(handle);
  const writable = await handle.createWritable();
  try {
    await writable.write(blob);
    await writable.close();
  } catch (error) {
    try { await writable.abort?.(); } catch { /* mantém o erro original */ }
    throw error;
  }
}
