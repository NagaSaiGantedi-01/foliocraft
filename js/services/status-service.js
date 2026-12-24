/**
 * Lightweight event bus for auto-save, backup, restore, and sync status messages.
 *
 * Save states: 'idle' | 'saving' | 'saved' | 'failed'
 * Labels:      ''     | 'Saving…' | 'Saved Locally' | 'Save Failed'
 */

const saveListeners = new Set();
const activityListeners = new Set();

let currentSaveState = {
  state: 'idle',
  label: 'Ready',
  detail: '',
  timestamp: null,
};

export function emitSaveStatus(state, detail = '') {
  const labelMap = {
    idle: 'Ready',
    saving: 'Saving…',
    saved: 'Saved Locally',
    failed: 'Save Failed',
  };
  currentSaveState = {
    state,
    label: labelMap[state] || 'Ready',
    detail,
    timestamp: new Date().toISOString(),
  };
  for (const fn of saveListeners) {
    try {
      fn(currentSaveState);
    } catch {
      // Keep other subscribers running
    }
  }
}

export function getSaveStatus() {
  return currentSaveState;
}

export function onSaveStatus(listener) {
  saveListeners.add(listener);
  listener(currentSaveState);
  return () => saveListeners.delete(listener);
}

export function emitActivity({ level = 'info', title = '', message = '', durationMs = 4500 }) {
  const payload = {
    level,
    title,
    message,
    durationMs,
    timestamp: new Date().toISOString(),
  };
  for (const fn of activityListeners) {
    try {
      fn(payload);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function onActivity(listener) {
  activityListeners.add(listener);
  return () => activityListeners.delete(listener);
}
