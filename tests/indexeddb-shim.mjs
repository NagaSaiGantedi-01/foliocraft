/**
 * Minimal, spec-faithful IndexedDB shim for Node.js automated tests only.
 * Not used by the browser app.
 */

function deepClone(val) {
  if (val === null || val === undefined) return val;
  if (val instanceof Blob) return val;
  if (val && typeof val === 'object' && val._mockHandle) return val;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(val);
    } catch {
      // Fallback for mixed non-cloneable test objects
    }
  }
  if (Array.isArray(val)) return val.map(deepClone);
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = deepClone(v);
    }
    return out;
  }
  return val;
}

class MockDOMStringList extends Array {
  contains(name) {
    return this.includes(name);
  }
}

class MockRequest {
  constructor() {
    this.result = undefined;
    this.error = null;
    this.onsuccess = null;
    this.onerror = null;
  }
  _resolve(result) {
    this.result = result;
    if (typeof this.onsuccess === 'function') this.onsuccess({ target: this });
  }
  _reject(err) {
    this.error = err;
    if (typeof this.onerror === 'function') this.onerror({ target: this });
  }
}

class MockIndex {
  constructor(store, name, keyPath) {
    this.store = store;
    this.name = name;
    this.keyPath = keyPath;
  }
  getAll(query) {
    const req = new MockRequest();
    this.store._tx._enqueue(() => {
      const results = [];
      for (const value of this.store._data.values()) {
        if (query === undefined || value[this.keyPath] === query) {
          results.push(deepClone(value));
        }
      }
      req._resolve(results);
    });
    return req;
  }
  getAllKeys(query) {
    const req = new MockRequest();
    this.store._tx._enqueue(() => {
      const keys = [];
      for (const [k, value] of this.store._data.entries()) {
        if (query === undefined || value[this.keyPath] === query) {
          keys.push(k);
        }
      }
      req._resolve(keys);
    });
    return req;
  }
}

class MockObjectStore {
  constructor(db, name, meta, tx) {
    this._db = db;
    this.name = name;
    this._meta = meta;
    this._data = meta.data;
    this._tx = tx;
  }
  createIndex(name, keyPath) {
    this._meta.indexes.set(name, keyPath);
    return new MockIndex(this, name, keyPath);
  }
  index(name) {
    const keyPath = this._meta.indexes.get(name);
    if (!keyPath) throw new Error(`Index not found: ${name}`);
    return new MockIndex(this, name, keyPath);
  }
  put(value) {
    const req = new MockRequest();
    const cloned = deepClone(value);
    const key = cloned[this._meta.keyPath];
    this._tx._enqueue(() => {
      this._data.set(key, cloned);
      req._resolve(key);
    });
    return req;
  }
  get(key) {
    const req = new MockRequest();
    this._tx._enqueue(() => {
      const found = this._data.get(key);
      req._resolve(found !== undefined ? deepClone(found) : undefined);
    });
    return req;
  }
  getAll() {
    const req = new MockRequest();
    this._tx._enqueue(() => {
      req._resolve(Array.from(this._data.values()).map(deepClone));
    });
    return req;
  }
  delete(key) {
    const req = new MockRequest();
    this._tx._enqueue(() => {
      this._data.delete(key);
      req._resolve(undefined);
    });
    return req;
  }
  clear() {
    const req = new MockRequest();
    this._tx._enqueue(() => {
      this._data.clear();
      req._resolve(undefined);
    });
    return req;
  }
}

class MockTransaction {
  constructor(db, storeNames) {
    this._db = db;
    this._storeNames = Array.isArray(storeNames) ? storeNames : [storeNames];
    this._queue = [];
    this._scheduled = false;
    this.oncomplete = null;
    this.onerror = null;
    this.onabort = null;
    this.error = null;
    this._scheduleFlush();
  }
  objectStore(name) {
    if (!this._storeNames.includes(name)) {
      throw new Error(`Object store "${name}" not in transaction`);
    }
    const meta = this._db._stores.get(name);
    return new MockObjectStore(this._db, name, meta, this);
  }
  _enqueue(fn) {
    this._queue.push(fn);
    this._scheduleFlush();
  }
  _scheduleFlush() {
    if (this._scheduled) return;
    this._scheduled = true;
    queueMicrotask(() => {
      try {
        while (this._queue.length > 0) {
          const op = this._queue.shift();
          op();
        }
        this._scheduled = false;
        if (typeof this.oncomplete === 'function') this.oncomplete({ target: this });
      } catch (err) {
        this.error = err;
        this._scheduled = false;
        if (typeof this.onerror === 'function') this.onerror({ target: this });
      }
    });
  }
}

class MockDatabase {
  constructor(name, version, backing) {
    this.name = name;
    this.version = version;
    this._stores = backing.stores;
    this.onversionchange = null;
  }
  get objectStoreNames() {
    return new MockDOMStringList(...this._stores.keys());
  }
  createObjectStore(name, { keyPath } = {}) {
    const meta = { keyPath, data: new Map(), indexes: new Map() };
    this._stores.set(name, meta);
    return new MockObjectStore(this, name, meta, { _enqueue: (fn) => fn() });
  }
  transaction(storeNames) {
    return new MockTransaction(this, storeNames);
  }
  close() {}
}

export function installIndexedDBShim() {
  const databases = new Map();

  globalThis.indexedDB = {
    open(name, version = 1) {
      const req = new MockRequest();
      queueMicrotask(() => {
        let backing = databases.get(name);
        const isUpgrade = !backing || backing.version < version;
        if (!backing) {
          backing = { version, stores: new Map() };
          databases.set(name, backing);
        }
        const db = new MockDatabase(name, version, backing);
        req.result = db;
        if (isUpgrade && typeof req.onupgradeneeded === 'function') {
          backing.version = version;
          req.onupgradeneeded({ target: req });
        }
        req._resolve(db);
      });
      return req;
    },
    deleteDatabase(name) {
      const req = new MockRequest();
      queueMicrotask(() => {
        databases.delete(name);
        req._resolve(undefined);
      });
      return req;
    },
  };
}
