/**
 * IndexedDB Adapter — Primary local database.
 * Completely decoupled from UI code.
 *
 * Stores:
 *  - portfolios : Student portfolio records keyed by `id`
 *  - assets     : Uploaded photo Blobs keyed by `id`, indexed by `portfolioId`
 *  - backups    : Local backup/restore activity history log
 *  - handles    : Persisted FileSystemDirectoryHandle objects
 */

import { DB_NAME, DB_VERSION, STORES } from '../config/constants.js';

let dbInstance = null;

function getIDBFactory() {
  if (typeof globalThis !== 'undefined' && globalThis.indexedDB) {
    return globalThis.indexedDB;
  }
  throw new Error('IndexedDB is not supported in this environment.');
}

function wrapRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
}

function wrapTransaction(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export function openDB() {
  if (dbInstance) {
    return Promise.resolve(dbInstance);
  }

  return new Promise((resolve, reject) => {
    const idb = getIDBFactory();
    const request = idb.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains(STORES.PORTFOLIOS)) {
        const pfStore = db.createObjectStore(STORES.PORTFOLIOS, { keyPath: 'id' });
        pfStore.createIndex('updatedAt', 'updatedAt', { unique: false });
        pfStore.createIndex('templateId', 'templateId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.ASSETS)) {
        const assetStore = db.createObjectStore(STORES.ASSETS, { keyPath: 'id' });
        assetStore.createIndex('portfolioId', 'portfolioId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.BACKUPS)) {
        const backupStore = db.createObjectStore(STORES.BACKUPS, { keyPath: 'id' });
        backupStore.createIndex('createdAt', 'createdAt', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.HANDLES)) {
        db.createObjectStore(STORES.HANDLES, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => {
      dbInstance = request.result;
      dbInstance.onversionchange = () => {
        dbInstance.close();
        dbInstance = null;
      };
      resolve(dbInstance);
    };

    request.onerror = () => {
      reject(request.error || new Error('Failed to open IndexedDB database'));
    };

    request.onblocked = () => {
      reject(new Error('Database upgrade blocked by another open tab. Please close other tabs and retry.'));
    };
  });
}

export function closeDB() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export async function deleteDatabase() {
  closeDB();
  const idb = getIDBFactory();
  await wrapRequest(idb.deleteDatabase(DB_NAME));
}

/* ---------------- Portfolios ---------------- */

export async function savePortfolio(record) {
  const db = await openDB();
  const tx = db.transaction(STORES.PORTFOLIOS, 'readwrite');
  const store = tx.objectStore(STORES.PORTFOLIOS);
  store.put(record);
  await wrapTransaction(tx);
  return record;
}

export async function getPortfolio(id) {
  const db = await openDB();
  const tx = db.transaction(STORES.PORTFOLIOS, 'readonly');
  const result = await wrapRequest(tx.objectStore(STORES.PORTFOLIOS).get(id));
  return result || null;
}

export async function getAllPortfolios() {
  const db = await openDB();
  const tx = db.transaction(STORES.PORTFOLIOS, 'readonly');
  const result = await wrapRequest(tx.objectStore(STORES.PORTFOLIOS).getAll());
  return Array.isArray(result) ? result : [];
}

/**
 * Deletes a portfolio and all linked assets atomically inside one transaction.
 */
export async function deletePortfolioAndAssets(id) {
  const db = await openDB();
  const tx = db.transaction([STORES.PORTFOLIOS, STORES.ASSETS], 'readwrite');
  const done = wrapTransaction(tx);
  tx.objectStore(STORES.PORTFOLIOS).delete(id);

  const assetStore = tx.objectStore(STORES.ASSETS);
  const index = assetStore.index('portfolioId');
  const keysReq = index.getAllKeys(id);
  keysReq.onsuccess = () => {
    const assetKeys = keysReq.result;
    if (Array.isArray(assetKeys)) {
      for (const key of assetKeys) {
        assetStore.delete(key);
      }
    }
  };
  await done;
  return true;
}

/* ---------------- Assets (Photo Blobs) ---------------- */

export async function saveAsset(asset) {
  const db = await openDB();
  const tx = db.transaction(STORES.ASSETS, 'readwrite');
  tx.objectStore(STORES.ASSETS).put(asset);
  await wrapTransaction(tx);
  return asset;
}

export async function getAsset(id) {
  if (!id) return null;
  const db = await openDB();
  const tx = db.transaction(STORES.ASSETS, 'readonly');
  const result = await wrapRequest(tx.objectStore(STORES.ASSETS).get(id));
  return result || null;
}

export async function getAssetsByPortfolio(portfolioId) {
  const db = await openDB();
  const tx = db.transaction(STORES.ASSETS, 'readonly');
  const index = tx.objectStore(STORES.ASSETS).index('portfolioId');
  const result = await wrapRequest(index.getAll(portfolioId));
  return Array.isArray(result) ? result : [];
}

export async function getAllAssets() {
  const db = await openDB();
  const tx = db.transaction(STORES.ASSETS, 'readonly');
  const result = await wrapRequest(tx.objectStore(STORES.ASSETS).getAll());
  return Array.isArray(result) ? result : [];
}

export async function deleteAsset(id) {
  if (!id) return false;
  const db = await openDB();
  const tx = db.transaction(STORES.ASSETS, 'readwrite');
  tx.objectStore(STORES.ASSETS).delete(id);
  await wrapTransaction(tx);
  return true;
}

export async function deleteAssetsByPortfolio(portfolioId) {
  const db = await openDB();
  const tx = db.transaction(STORES.ASSETS, 'readwrite');
  const done = wrapTransaction(tx);
  const store = tx.objectStore(STORES.ASSETS);
  const index = store.index('portfolioId');
  const keysReq = index.getAllKeys(portfolioId);
  keysReq.onsuccess = () => {
    const keys = keysReq.result;
    if (Array.isArray(keys)) {
      for (const key of keys) {
        store.delete(key);
      }
    }
  };
  await done;
  return true;
}

/* ---------------- Backup Logs ---------------- */

export async function addBackupLog(entry) {
  const db = await openDB();
  const tx = db.transaction(STORES.BACKUPS, 'readwrite');
  tx.objectStore(STORES.BACKUPS).put(entry);
  await wrapTransaction(tx);
  return entry;
}

export async function getBackupLogs(limit = 20) {
  const db = await openDB();
  const tx = db.transaction(STORES.BACKUPS, 'readonly');
  const all = await wrapRequest(tx.objectStore(STORES.BACKUPS).getAll());
  const list = Array.isArray(all) ? all : [];
  list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return limit > 0 ? list.slice(0, limit) : list;
}

/* ---------------- Directory Handles ---------------- */

export async function saveHandle(key, handle) {
  const db = await openDB();
  const tx = db.transaction(STORES.HANDLES, 'readwrite');
  tx.objectStore(STORES.HANDLES).put({ key, handle, savedAt: new Date().toISOString() });
  await wrapTransaction(tx);
  return true;
}

export async function getHandle(key) {
  const db = await openDB();
  const tx = db.transaction(STORES.HANDLES, 'readonly');
  const record = await wrapRequest(tx.objectStore(STORES.HANDLES).get(key));
  return record ? record.handle : null;
}

export async function deleteHandle(key) {
  const db = await openDB();
  const tx = db.transaction(STORES.HANDLES, 'readwrite');
  tx.objectStore(STORES.HANDLES).delete(key);
  await wrapTransaction(tx);
  return true;
}

/* ---------------- Maintenance & Wipe ---------------- */

export async function clearAllStores() {
  const db = await openDB();
  const storeNames = [STORES.PORTFOLIOS, STORES.ASSETS, STORES.BACKUPS, STORES.HANDLES];
  const tx = db.transaction(storeNames, 'readwrite');
  for (const name of storeNames) {
    tx.objectStore(name).clear();
  }
  await wrapTransaction(tx);
  return true;
}

export async function getStorageEstimate() {
  if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
    try {
      const est = await navigator.storage.estimate();
      return {
        supported: true,
        usage: est.usage || 0,
        quota: est.quota || 0,
      };
    } catch {
      return { supported: false, usage: 0, quota: 0 };
    }
  }
  return { supported: false, usage: 0, quota: 0 };
}

export async function requestPersistentStorage() {
  if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }
  return false;
}
