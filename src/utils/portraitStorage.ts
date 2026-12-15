const DB_NAME = 'lumen_avatar_media_db';
const STORE_NAME = 'portraits';
const CUSTOM_PORTRAIT_KEY = 'custom_portrait_v1';

function openPortraitDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open portrait DB'));
  });
}

export async function saveCustomPortrait(dataUrl: string): Promise<void> {
  try {
    const db = await openPortraitDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(dataUrl, CUSTOM_PORTRAIT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to store portrait'));
    });
    db.close();
  } catch {
    // Ignore storage rejection in restricted private browsing modes
  }
}

export async function loadCustomPortrait(): Promise<string | null> {
  try {
    const db = await openPortraitDb();
    const result = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(CUSTOM_PORTRAIT_KEY);
      req.onsuccess = () =>
        resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error ?? new Error('Failed to read portrait'));
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function clearCustomPortrait(): Promise<void> {
  try {
    const db = await openPortraitDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(CUSTOM_PORTRAIT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear portrait'));
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}
