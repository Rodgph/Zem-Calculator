const DATABASE_NAME = 'zem-calculator-import-recovery';
const DATABASE_VERSION = 1;
const ACTIVE_IMPORT_ID = 'active';

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('state')) {
        database.createObjectStore('state', { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains('files')) {
        database.createObjectStore('files', { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Não consegui abrir o armazenamento local.'));
    request.onblocked = () => reject(new Error('O armazenamento da importação está bloqueado por outra aba.'));
  });
}

function waitForTransaction(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error('Falha ao salvar o progresso da importação.'));
    transaction.onabort = () => reject(transaction.error || new Error('O salvamento do progresso da importação foi cancelado.'));
  });
}

function getRequestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Falha ao ler o progresso da importação.'));
  });
}

export async function saveImportRecovery(recovery, entriesToSave = null) {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(['state', 'files'], 'readwrite');
    const completed = waitForTransaction(transaction);
    const state = transaction.objectStore('state');
    const files = transaction.objectStore('files');
    const record = {
      ...recovery,
      id: ACTIVE_IMPORT_ID,
      entries: recovery.entries.map(({ id, name }) => ({ id, name })),
    };
    const previousRequest = state.get(ACTIVE_IMPORT_ID);
    previousRequest.onsuccess = () => {
      const currentIds = new Set(record.entries.map(entry => entry.id));
      (previousRequest.result?.entries || []).forEach(entry => {
        if (!currentIds.has(entry.id)) files.delete(entry.id);
      });
      state.put(record);
      for (const entry of entriesToSave || []) {
        files.put({ id: entry.id, file: entry.file });
      }
    };
    previousRequest.onerror = () => transaction.abort();
    await completed;
  } finally {
    database.close();
  }
}

export async function loadImportRecovery() {
  const database = await openDatabase();
  try {
    const stateTransaction = database.transaction('state', 'readonly');
    const state = await getRequestResult(stateTransaction.objectStore('state').get(ACTIVE_IMPORT_ID));
    if (!state) return null;

    const fileTransaction = database.transaction('files', 'readonly');
    const fileStore = fileTransaction.objectStore('files');
    const entries = await Promise.all(state.entries.map(async entry => {
      const stored = await getRequestResult(fileStore.get(entry.id));
      if (!stored?.file) {
        throw new Error(`O arquivo ${entry.name} não está mais disponível para retomar a importação.`);
      }
      const file = stored.file instanceof File
        ? stored.file
        : new File([stored.file], entry.name, { type: stored.file.type || 'application/octet-stream' });
      return { ...entry, file };
    }));
    return { ...state, entries };
  } finally {
    database.close();
  }
}

export async function clearImportRecovery() {
  const database = await openDatabase();
  try {
    const stateTransaction = database.transaction('state', 'readonly');
    const state = await getRequestResult(stateTransaction.objectStore('state').get(ACTIVE_IMPORT_ID));
    const transaction = database.transaction(['state', 'files'], 'readwrite');
    const completed = waitForTransaction(transaction);
    transaction.objectStore('state').delete(ACTIVE_IMPORT_ID);
    if (state?.entries) {
      const files = transaction.objectStore('files');
      state.entries.forEach(entry => files.delete(entry.id));
    }
    await completed;
  } finally {
    database.close();
  }
}
