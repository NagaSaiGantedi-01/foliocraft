/**
 * File System Adapter
 * Uses the File System Access API where supported (Chrome, Edge, Opera desktop),
 * and provides a seamless download / file-picker fallback for all other browsers.
 */

import { HANDLE_KEYS } from '../config/constants.js';
import { deleteHandle, getHandle, saveHandle } from './indexeddb-adapter.js';

export function isFileSystemAccessSupported() {
  return (
    typeof globalThis !== 'undefined' &&
    typeof globalThis.showDirectoryPicker === 'function'
  );
}

export async function pickBackupDirectory() {
  if (!isFileSystemAccessSupported()) {
    throw new Error('Your browser does not support direct folder access. Downloads will be used instead.');
  }
  const handle = await globalThis.showDirectoryPicker({
    id: 'spg-backup-folder',
    mode: 'readwrite',
  });
  await saveHandle(HANDLE_KEYS.BACKUP_DIR, handle);
  return handle;
}

export async function getSavedBackupDirectory() {
  if (!isFileSystemAccessSupported()) return null;
  try {
    return await getHandle(HANDLE_KEYS.BACKUP_DIR);
  } catch {
    return null;
  }
}

export async function clearSavedBackupDirectory() {
  try {
    await deleteHandle(HANDLE_KEYS.BACKUP_DIR);
  } catch {
    // Ignore if already absent
  }
}

export async function queryDirectoryPermission(handle, mode = 'readwrite') {
  if (!handle || typeof handle.queryPermission !== 'function') return 'unavailable';
  try {
    return await handle.queryPermission({ mode });
  } catch {
    return 'denied';
  }
}

export async function verifyDirectoryPermission(handle, mode = 'readwrite') {
  if (!handle) return false;
  try {
    if (typeof handle.queryPermission === 'function') {
      const current = await handle.queryPermission({ mode });
      if (current === 'granted') return true;
    }
    if (typeof handle.requestPermission === 'function') {
      const requested = await handle.requestPermission({ mode });
      return requested === 'granted';
    }
    return false;
  } catch {
    return false;
  }
}

async function getNestedDirectory(rootHandle, subdirs = [], create = true) {
  let current = rootHandle;
  for (const dirName of subdirs) {
    if (!dirName) continue;
    current = await current.getDirectoryHandle(dirName, { create });
  }
  return current;
}

export async function writeFileToDirectory(dirHandle, filename, content, subdirs = []) {
  const targetDir = await getNestedDirectory(dirHandle, subdirs, true);
  const fileHandle = await targetDir.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
  return { filename, folderName: dirHandle.name, subdirs };
}

export async function listBackupFilesInDirectory(dirHandle) {
  const files = [];
  if (!dirHandle || typeof dirHandle.values !== 'function') return files;
  for await (const entry of dirHandle.values()) {
    if (entry.kind === 'file' && /\.(zip|json)$/i.test(entry.name)) {
      const file = await entry.getFile();
      files.push({
        name: entry.name,
        size: file.size,
        lastModified: file.lastModified,
        handle: entry,
        file,
      });
    }
  }
  files.sort((a, b) => b.lastModified - a.lastModified);
  return files;
}

export function downloadBlob(blob, filename) {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('Browser download API is not available in this environment.');
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 500);
  return { method: 'download', filename };
}

/**
 * Saves a Blob/string either into the selected local folder (if permitted & requested)
 * or seamlessly falls back to a browser download.
 */
export async function saveFileSmart({
  filename,
  blob,
  dirHandle = null,
  useFolder = true,
  requestPermission = true,
  subdirs = [],
}) {
  if (useFolder && dirHandle && isFileSystemAccessSupported()) {
    const allowed = requestPermission
      ? await verifyDirectoryPermission(dirHandle, 'readwrite')
      : (await queryDirectoryPermission(dirHandle, 'readwrite')) === 'granted';

    if (allowed) {
      await writeFileToDirectory(dirHandle, filename, blob, subdirs);
      return {
        method: 'folder',
        filename,
        folderName: dirHandle.name,
        subdirs,
      };
    }
  }

  downloadBlob(blob, filename);
  return {
    method: 'download',
    filename,
    folderName: null,
  };
}

export function pickFileViaInput({ accept = '.zip,.json', multiple = false } = {}) {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve([]);
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = 'none';

    const cleanup = () => {
      setTimeout(() => input.remove(), 200);
    };

    input.addEventListener('change', () => {
      const files = input.files ? Array.from(input.files) : [];
      cleanup();
      resolve(files);
    });

    input.addEventListener('cancel', () => {
      cleanup();
      resolve([]);
    });

    document.body.appendChild(input);
    input.click();
  });
}
