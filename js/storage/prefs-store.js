/**
 * Small preferences store using localStorage ONLY.
 * No student portfolio content or photographs are ever written here.
 */

import { PREF_KEYS } from '../config/constants.js';

const memoryFallback = new Map();

function getStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const testKey = '__spg_test__';
      globalThis.localStorage.setItem(testKey, '1');
      globalThis.localStorage.removeItem(testKey);
      return globalThis.localStorage;
    }
  } catch {
    // Fallback to in-memory map (e.g., restricted context or tests)
  }
  return null;
}

export function getPref(key, defaultValue = null) {
  const store = getStorage();
  if (store) {
    const raw = store.getItem(key);
    return raw === null ? defaultValue : raw;
  }
  return memoryFallback.has(key) ? memoryFallback.get(key) : defaultValue;
}

export function setPref(key, value) {
  const store = getStorage();
  if (value === null || value === undefined) {
    removePref(key);
    return;
  }
  const strValue = String(value);
  if (store) {
    store.setItem(key, strValue);
  } else {
    memoryFallback.set(key, strValue);
  }
}

export function removePref(key) {
  const store = getStorage();
  if (store) {
    store.removeItem(key);
  } else {
    memoryFallback.delete(key);
  }
}

export function getBoolPref(key, defaultValue = false) {
  const val = getPref(key, null);
  if (val === null) return defaultValue;
  return val === 'true';
}

export function setBoolPref(key, flag) {
  setPref(key, flag ? 'true' : 'false');
}

export function getTheme() {
  return getPref(PREF_KEYS.UI_THEME, 'light');
}

export function setTheme(theme) {
  const safe = theme === 'dark' ? 'dark' : 'light';
  setPref(PREF_KEYS.UI_THEME, safe);
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-theme', safe);
  }
  return safe;
}

export function applySavedTheme() {
  return setTheme(getTheme());
}

export function getActivePortfolioId() {
  return getPref(PREF_KEYS.ACTIVE_PORTFOLIO_ID, null);
}

export function setActivePortfolioId(id) {
  setPref(PREF_KEYS.ACTIVE_PORTFOLIO_ID, id);
}

export function getDefaultTemplate() {
  return getPref(PREF_KEYS.DEFAULT_TEMPLATE, 'modern');
}

export function setDefaultTemplate(templateId) {
  setPref(PREF_KEYS.DEFAULT_TEMPLATE, templateId);
}

export function isSyncToFolderEnabled() {
  return getBoolPref(PREF_KEYS.SYNC_TO_FOLDER, false);
}

export function setSyncToFolderEnabled(enabled) {
  setBoolPref(PREF_KEYS.SYNC_TO_FOLDER, enabled);
}

export function getLastBackupAt() {
  return getPref(PREF_KEYS.LAST_BACKUP_AT, null);
}

export function setLastBackupAt(isoString) {
  setPref(PREF_KEYS.LAST_BACKUP_AT, isoString);
}

export function clearAllPrefs() {
  Object.values(PREF_KEYS).forEach((key) => removePref(key));
}
