/**
 * Backup & Restore Service
 * Handles:
 *  - Single portfolio JSON export & complete JSON export
 *  - Single portfolio ZIP backup & complete ZIP backup (JSON + photo + optional PDF)
 *  - Import & restore from JSON or ZIP with safe Merge / Replace modes
 *  - Optional manual Sync to Folder
 *  - Activity logging & reminder timestamp updates
 */

import { HANDLE_KEYS, APP_VERSION, BACKUP_FORMAT_ID, SCHEMA_VERSION } from '../config/constants.js';
import { generateId, slugify } from '../config/sample-data.js';
import {
  addBackupLog,
  clearAllStores,
  deleteAssetsByPortfolio,
  getBackupLogs,
  getHandle,
  saveAsset,
  saveHandle,
  savePortfolio as dbSavePortfolio,
} from '../storage/indexeddb-adapter.js';
import {
  getSavedBackupDirectory,
  isFileSystemAccessSupported,
  saveFileSmart,
} from '../storage/filesystem-adapter.js';
import { setLastBackupAt } from '../storage/prefs-store.js';
import {
  blobToDataUrl,
  dataUrlToBlob,
  extensionFromMime,
  mimeFromFilename,
} from './media-service.js';
import {
  getPortfolio,
  getPortfolioPhotoAsset,
  listPortfolios,
  normalizePortfolio,
  savePortfolio,
} from './portfolio-service.js';
import { emitActivity } from './status-service.js';

function getJSZip(injected) {
  const Ctor = injected || (typeof globalThis !== 'undefined' ? globalThis.JSZip : null);
  if (!Ctor) {
    throw new Error('JSZip library is not loaded. Make sure js/vendor/jszip.min.js is included.');
  }
  return Ctor;
}

function dateStamp() {
  return new Date().toISOString().slice(0, 10);
}

function buildEntryFolderName(portfolio) {
  const slug = slugify(portfolio.personal.fullName || portfolio.title, 'student');
  const shortId = String(portfolio.id || '').replace(/^pf_/, '').slice(0, 8) || 'item';
  return `${slug}_${shortId}`;
}

/* ---------------- JSON Build & Export ---------------- */

export async function buildPortfolioJsonPayload(portfolioId, { includePhotoDataUrl = true } = {}) {
  const portfolio = await getPortfolio(portfolioId);
  if (!portfolio) throw new Error('Portfolio not found.');

  let embeddedPhoto = null;
  if (includePhotoDataUrl && portfolio.photoAssetId) {
    const asset = await getPortfolioPhotoAsset(portfolio);
    if (asset && asset.blob) {
      const dataUrl = await blobToDataUrl(asset.blob);
      embeddedPhoto = {
        filename: asset.filename || `photo.${extensionFromMime(asset.mimeType)}`,
        mimeType: asset.mimeType || asset.blob.type || 'image/jpeg',
        dataUrl,
      };
    }
  }

  return {
    format: BACKUP_FORMAT_ID,
    type: 'single-json',
    schemaVersion: SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    portfolios: [
      {
        portfolio,
        photo: embeddedPhoto,
      },
    ],
  };
}

export async function buildAllPortfoliosJsonPayload({ includePhotoDataUrl = true } = {}) {
  const all = await listPortfolios();
  const items = [];
  for (const portfolio of all) {
    let embeddedPhoto = null;
    if (includePhotoDataUrl && portfolio.photoAssetId) {
      const asset = await getPortfolioPhotoAsset(portfolio);
      if (asset && asset.blob) {
        embeddedPhoto = {
          filename: asset.filename || `photo.${extensionFromMime(asset.mimeType)}`,
          mimeType: asset.mimeType || asset.blob.type || 'image/jpeg',
          dataUrl: await blobToDataUrl(asset.blob),
        };
      }
    }
    items.push({ portfolio, photo: embeddedPhoto });
  }

  return {
    format: BACKUP_FORMAT_ID,
    type: 'all-json',
    schemaVersion: SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    portfolioCount: items.length,
    portfolios: items,
  };
}

export async function exportPortfolioJSON(portfolioId, { dirHandle = null, useFolder = true } = {}) {
  const payload = await buildPortfolioJsonPayload(portfolioId, { includePhotoDataUrl: true });
  const pf = payload.portfolios[0].portfolio;
  const filename = `${slugify(pf.personal.fullName || pf.title)}_portfolio.json`;
  const jsonString = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json' });

  const resolvedDir = dirHandle || (useFolder ? await getSavedBackupDirectory() : null);
  const result = await saveFileSmart({
    filename,
    blob,
    dirHandle: resolvedDir,
    useFolder,
  });

  const now = new Date().toISOString();
  await savePortfolio({ ...pf, lastExportedAt: now }, { emitStatus: false, touchUpdatedAt: false });
  setLastBackupAt(now);
  await addBackupLog({
    id: generateId('bk'),
    type: 'json-single',
    scope: 'single',
    method: result.method,
    filename: result.filename,
    folderName: result.folderName || null,
    portfolioCount: 1,
    createdAt: now,
    status: 'success',
  });

  emitActivity({
    level: 'success',
    title: 'JSON Exported',
    message:
      result.method === 'folder'
        ? `Saved ${filename} to folder "${result.folderName}".`
        : `Downloaded ${filename} to your computer.`,
  });

  return { ...result, payload };
}

export async function exportAllJSON({ dirHandle = null, useFolder = true } = {}) {
  const payload = await buildAllPortfoliosJsonPayload({ includePhotoDataUrl: true });
  if (payload.portfolioCount === 0) {
    throw new Error('There are no portfolios to export yet.');
  }
  const filename = `StudentPortfolios_All_${dateStamp()}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });

  const resolvedDir = dirHandle || (useFolder ? await getSavedBackupDirectory() : null);
  const result = await saveFileSmart({
    filename,
    blob,
    dirHandle: resolvedDir,
    useFolder,
  });

  const now = new Date().toISOString();
  for (const item of payload.portfolios) {
    await savePortfolio({ ...item.portfolio, lastExportedAt: now }, { emitStatus: false, touchUpdatedAt: false });
  }
  setLastBackupAt(now);
  await addBackupLog({
    id: generateId('bk'),
    type: 'json-all',
    scope: 'all',
    method: result.method,
    filename: result.filename,
    folderName: result.folderName || null,
    portfolioCount: payload.portfolioCount,
    createdAt: now,
    status: 'success',
  });

  emitActivity({
    level: 'success',
    title: 'All Portfolios Exported (JSON)',
    message:
      result.method === 'folder'
        ? `Saved ${filename} (${payload.portfolioCount} portfolios) to "${result.folderName}".`
        : `Downloaded ${filename} (${payload.portfolioCount} portfolios).`,
  });

  return { ...result, payload };
}

/* ---------------- ZIP Backup Creation & Export ---------------- */

/**
 * Builds a complete ZIP backup Blob containing:
 *  - manifest.json
 *  - portfolios/<slug_id>/portfolio.json
 *  - portfolios/<slug_id>/photo.<ext> (if uploaded)
 *  - portfolios/<slug_id>/portfolio.pdf (if pdfGenerator returns a Blob)
 */
export async function createBackupZipBlob({
  portfolioIds = null,
  includePdf = true,
  pdfGenerator = null,
  JSZipCtor = null,
} = {}) {
  const JSZipLib = getJSZip(JSZipCtor);
  const zip = new JSZipLib();

  let targets = [];
  const scope = Array.isArray(portfolioIds) && portfolioIds.length > 0 ? 'single' : 'all';

  if (scope === 'single') {
    for (const id of portfolioIds) {
      const p = await getPortfolio(id);
      if (p) targets.push(p);
    }
  } else {
    targets = await listPortfolios();
  }

  if (targets.length === 0) {
    throw new Error('No portfolios found to include in backup.');
  }

  const now = new Date().toISOString();
  const manifestEntries = [];
  const rootFolder = zip.folder('portfolios');

  for (const portfolio of targets) {
    const folderName = buildEntryFolderName(portfolio);
    const entryDir = rootFolder.folder(folderName);

    const jsonData = {
      format: BACKUP_FORMAT_ID,
      schemaVersion: SCHEMA_VERSION,
      appVersion: APP_VERSION,
      exportedAt: now,
      portfolio,
    };
    entryDir.file('portfolio.json', JSON.stringify(jsonData, null, 2));

    let photoFilename = null;
    if (portfolio.photoAssetId) {
      const asset = await getPortfolioPhotoAsset(portfolio);
      if (asset && asset.blob) {
        const ext = extensionFromMime(asset.mimeType || asset.blob.type);
        photoFilename = `photo.${ext}`;
        const photoData = typeof asset.blob.arrayBuffer === 'function'
          ? await asset.blob.arrayBuffer()
          : asset.blob;
        entryDir.file(photoFilename, photoData);
      }
    }

    let pdfFilename = null;
    if (includePdf && typeof pdfGenerator === 'function') {
      try {
        const pdfBlob = await pdfGenerator(portfolio);
        if (pdfBlob) {
          pdfFilename = 'portfolio.pdf';
          const pdfData = typeof pdfBlob.arrayBuffer === 'function'
            ? await pdfBlob.arrayBuffer()
            : pdfBlob;
          entryDir.file(pdfFilename, pdfData);
        }
      } catch (err) {
        // Record gracefully without aborting data backup
        console.warn(`PDF skipped for ${portfolio.id}:`, err);
      }
    }

    manifestEntries.push({
      id: portfolio.id,
      title: portfolio.title,
      fullName: portfolio.personal.fullName,
      templateId: portfolio.templateId,
      folder: `portfolios/${folderName}`,
      files: {
        json: `portfolios/${folderName}/portfolio.json`,
        photo: photoFilename ? `portfolios/${folderName}/${photoFilename}` : null,
        pdf: pdfFilename ? `portfolios/${folderName}/${pdfFilename}` : null,
      },
      updatedAt: portfolio.updatedAt,
    });
  }

  const manifest = {
    format: BACKUP_FORMAT_ID,
    type: scope === 'single' && targets.length === 1 ? 'zip-single' : 'zip-all',
    scope: scope === 'single' && targets.length === 1 ? 'single' : 'all',
    schemaVersion: SCHEMA_VERSION,
    appVersion: APP_VERSION,
    createdAt: now,
    portfolioCount: targets.length,
    photoCount: manifestEntries.filter((e) => Boolean(e.files.photo)).length,
    pdfCount: manifestEntries.filter((e) => Boolean(e.files.pdf)).length,
    entries: manifestEntries,
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return { zipBlob, manifest, targets };
}

export async function exportBackupZip({
  portfolioIds = null,
  includePdf = true,
  pdfGenerator = null,
  dirHandle = null,
  useFolder = true,
  JSZipCtor = null,
} = {}) {
  const { zipBlob, manifest, targets } = await createBackupZipBlob({
    portfolioIds,
    includePdf,
    pdfGenerator,
    JSZipCtor,
  });

  const isSingle = targets.length === 1 && Array.isArray(portfolioIds) && portfolioIds.length === 1;
  const filename = isSingle
    ? `${slugify(targets[0].personal.fullName || targets[0].title)}_Backup_${dateStamp()}.zip`
    : `StudentPortfolios_Backup_${dateStamp()}.zip`;

  const resolvedDir = dirHandle || (useFolder ? await getSavedBackupDirectory() : null);
  const result = await saveFileSmart({
    filename,
    blob: zipBlob,
    dirHandle: resolvedDir,
    useFolder,
  });

  const now = manifest.createdAt;
  for (const portfolio of targets) {
    await savePortfolio({ ...portfolio, lastExportedAt: now }, { emitStatus: false, touchUpdatedAt: false });
  }
  setLastBackupAt(now);

  await addBackupLog({
    id: generateId('bk'),
    type: isSingle ? 'zip-single' : 'zip-all',
    scope: isSingle ? 'single' : 'all',
    method: result.method,
    filename: result.filename,
    folderName: result.folderName || null,
    portfolioCount: manifest.portfolioCount,
    photoCount: manifest.photoCount,
    pdfCount: manifest.pdfCount,
    createdAt: now,
    status: 'success',
  });

  emitActivity({
    level: 'success',
    title: isSingle ? 'Portfolio ZIP Backup Saved' : 'Complete ZIP Backup Saved',
    message:
      result.method === 'folder'
        ? `Saved ${filename} (${manifest.portfolioCount} portfolio${manifest.portfolioCount !== 1 ? 's' : ''}, ${manifest.photoCount} photo${manifest.photoCount !== 1 ? 's' : ''}, ${manifest.pdfCount} PDF${manifest.pdfCount !== 1 ? 's' : ''}) to "${result.folderName}".`
        : `Downloaded ${filename} (${manifest.portfolioCount} portfolio${manifest.portfolioCount !== 1 ? 's' : ''}).`,
    durationMs: 6000,
  });

  return { ...result, manifest, zipBlob };
}

/* ---------------- Import & Restore (JSON & ZIP) ---------------- */

function readFileAsArrayBuffer(fileOrBlob) {
  if (typeof fileOrBlob.arrayBuffer === 'function') {
    return fileOrBlob.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read backup file.'));
    reader.readAsArrayBuffer(fileOrBlob);
  });
}

function readFileAsText(fileOrBlob) {
  if (typeof fileOrBlob.text === 'function') {
    return fileOrBlob.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read backup text.'));
    reader.readAsText(fileOrBlob);
  });
}

function parseJsonPayload(parsedJson) {
  const warnings = [];
  if (!parsedJson || typeof parsedJson !== 'object') {
    throw new Error('Invalid JSON file format.');
  }

  let items = [];

  if (parsedJson.format === BACKUP_FORMAT_ID && Array.isArray(parsedJson.portfolios)) {
    items = parsedJson.portfolios.map((entry) => {
      if (entry.portfolio) {
        let photo = null;
        if (entry.photo && entry.photo.dataUrl) {
          try {
            photo = {
              blob: dataUrlToBlob(entry.photo.dataUrl),
              mimeType: entry.photo.mimeType || 'image/jpeg',
              filename: entry.photo.filename || 'photo.jpg',
            };
          } catch {
            warnings.push(`Could not decode embedded photo for "${entry.portfolio.title || 'portfolio'}".`);
          }
        }
        return { portfolio: normalizePortfolio(entry.portfolio), photo };
      }
      return { portfolio: normalizePortfolio(entry), photo: null };
    });
  } else if (parsedJson.portfolio && typeof parsedJson.portfolio === 'object') {
    items = [{ portfolio: normalizePortfolio(parsedJson.portfolio), photo: null }];
  } else if (parsedJson.personal && typeof parsedJson.personal === 'object') {
    items = [{ portfolio: normalizePortfolio(parsedJson), photo: null }];
  } else {
    throw new Error('Unrecognized portfolio JSON structure. Please select a valid export file.');
  }

  if (items.length === 0) {
    throw new Error('No portfolios found inside this JSON file.');
  }

  return {
    sourceType: 'json',
    scope: items.length === 1 ? 'single' : 'all',
    createdAt: parsedJson.exportedAt || new Date().toISOString(),
    schemaVersion: parsedJson.schemaVersion || SCHEMA_VERSION,
    items,
    photoCount: items.filter((i) => Boolean(i.photo)).length,
    warnings,
  };
}

export async function parseBackupFile(fileOrBlob, { JSZipCtor = null } = {}) {
  if (!fileOrBlob) throw new Error('No backup file provided.');
  const name = String(fileOrBlob.name || '').toLowerCase();
  const isZip = name.endsWith('.zip') || fileOrBlob.type === 'application/zip' || fileOrBlob.type === 'application/x-zip-compressed';

  if (!isZip) {
    const text = await readFileAsText(fileOrBlob);
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error('The selected file is not valid JSON.');
    }
    return parseJsonPayload(json);
  }

  const JSZipLib = getJSZip(JSZipCtor);
  const buffer = await readFileAsArrayBuffer(fileOrBlob);
  const zip = await JSZipLib.loadAsync(buffer);
  const warnings = [];
  const items = [];

  const manifestFile = zip.file('manifest.json');
  let manifest = null;
  if (manifestFile) {
    try {
      manifest = JSON.parse(await manifestFile.async('string'));
    } catch {
      warnings.push('manifest.json could not be parsed; falling back to scanning portfolio JSON files.');
    }
  }

  if (manifest && Array.isArray(manifest.entries) && manifest.entries.length > 0) {
    for (const entry of manifest.entries) {
      const jsonPath = entry.files && entry.files.json;
      const jsonZipFile = jsonPath ? zip.file(jsonPath) : null;
      if (!jsonZipFile) {
        warnings.push(`Missing JSON file in archive for "${entry.title || entry.id}".`);
        continue;
      }

      const rawObj = JSON.parse(await jsonZipFile.async('string'));
      const pfData = rawObj.portfolio || rawObj;
      const portfolio = normalizePortfolio(pfData);

      let photo = null;
      if (entry.files && entry.files.photo) {
        const photoZipFile = zip.file(entry.files.photo);
        if (photoZipFile) {
          const mimeType = mimeFromFilename(entry.files.photo);
          const photoBytes = await photoZipFile.async('uint8array');
          const blob = new Blob([photoBytes], { type: mimeType });
          photo = {
            blob,
            mimeType,
            filename: entry.files.photo.split('/').pop(),
          };
        } else {
          warnings.push(`Missing photo file (${entry.files.photo}) for "${portfolio.title}".`);
        }
      }

      items.push({ portfolio, photo });
    }
  } else {
    // Fallback scan for any portfolio.json files in archive
    const jsonFiles = zip.file(/portfolio\.json$/i);
    for (const zf of jsonFiles) {
      const rawObj = JSON.parse(await zf.async('string'));
      const portfolio = normalizePortfolio(rawObj.portfolio || rawObj);
      const dirPrefix = zf.name.replace(/portfolio\.json$/i, '');
      const photoMatches = zip.file(new RegExp(`^${dirPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}photo\\.(jpg|jpeg|png|webp|gif)$`, 'i'));

      let photo = null;
      if (photoMatches.length > 0) {
        const pfEntry = photoMatches[0];
        const mimeType = mimeFromFilename(pfEntry.name);
        const photoBytes = await pfEntry.async('uint8array');
        photo = {
          blob: new Blob([photoBytes], { type: mimeType }),
          mimeType,
          filename: pfEntry.name.split('/').pop(),
        };
      }
      items.push({ portfolio, photo });
    }
  }

  if (items.length === 0) {
    throw new Error('No valid student portfolios were found inside the ZIP archive.');
  }

  return {
    sourceType: 'zip',
    scope: (manifest && manifest.scope) || (items.length === 1 ? 'single' : 'all'),
    createdAt: (manifest && manifest.createdAt) || new Date().toISOString(),
    schemaVersion: (manifest && manifest.schemaVersion) || SCHEMA_VERSION,
    items,
    photoCount: items.filter((i) => Boolean(i.photo)).length,
    warnings,
  };
}

/**
 * Restores parsed backup items into IndexedDB.
 *
 * mode = 'merge'   : Keeps all existing portfolios. Duplicate IDs receive fresh UUIDs
 *                    and "(Restored)" title suffix so nothing is overwritten.
 * mode = 'replace' :
 *   - If replaceAllExisting is true, clears existing portfolios & assets first
 *     (preserving the user's saved backup folder handle).
 *   - Otherwise replaces matching IDs while keeping unrelated portfolios intact.
 */
export async function restoreFromParsedBackup(parsed, { mode = 'merge', replaceAllExisting = false } = {}) {
  if (!parsed || !Array.isArray(parsed.items) || parsed.items.length === 0) {
    throw new Error('Nothing to restore.');
  }

  const existingList = await listPortfolios();
  const existingIds = new Set(existingList.map((p) => p.id));
  const now = new Date().toISOString();

  // Preserve saved directory handle if doing full wipe-and-replace
  let savedDirHandle = null;
  if (mode === 'replace' && replaceAllExisting) {
    savedDirHandle = await getHandle(HANDLE_KEYS.BACKUP_DIR);
    await clearAllStores();
    if (savedDirHandle) {
      await saveHandle(HANDLE_KEYS.BACKUP_DIR, savedDirHandle);
    }
    existingIds.clear();
  }

  let restoredCount = 0;
  let renamedCount = 0;
  let replacedCount = 0;
  let restoredPhotos = 0;
  const restoredIds = [];

  for (const item of parsed.items) {
    const incoming = normalizePortfolio(item.portfolio);
    const idExists = existingIds.has(incoming.id);

    let targetPortfolio = { ...incoming };

    if (mode === 'merge' && idExists) {
      targetPortfolio.id = generateId('pf');
      targetPortfolio.title = `${targetPortfolio.title} (Restored)`;
      targetPortfolio.photoAssetId = null;
      renamedCount += 1;
    } else if (mode === 'replace' && idExists) {
      await deleteAssetsByPortfolio(targetPortfolio.id);
      replacedCount += 1;
    } else {
      targetPortfolio.photoAssetId = null;
    }

    if (item.photo && item.photo.blob) {
      const assetId = generateId('img');
      await saveAsset({
        id: assetId,
        portfolioId: targetPortfolio.id,
        kind: 'profile-photo',
        mimeType: item.photo.mimeType || item.photo.blob.type || 'image/jpeg',
        filename: item.photo.filename || 'photo.jpg',
        size: item.photo.blob.size || 0,
        blob: item.photo.blob,
        createdAt: now,
      });
      targetPortfolio.photoAssetId = assetId;
      targetPortfolio.imageMode = 'photo';
      restoredPhotos += 1;
    } else if (targetPortfolio.imageMode === 'photo' && !targetPortfolio.photoAssetId) {
      targetPortfolio.imageMode = 'avatar';
    }

    targetPortfolio.updatedAt = now;
    await dbSavePortfolio(targetPortfolio);
    existingIds.add(targetPortfolio.id);
    restoredIds.push(targetPortfolio.id);
    restoredCount += 1;
  }

  await addBackupLog({
    id: generateId('bk'),
    type: `restore-${parsed.sourceType}-${mode}`,
    scope: parsed.scope,
    method: mode,
    filename: `${parsed.sourceType.toUpperCase()} Restore`,
    portfolioCount: restoredCount,
    photoCount: restoredPhotos,
    createdAt: now,
    status: 'success',
  });

  emitActivity({
    level: 'success',
    title: mode === 'replace' ? 'Backup Restored (Replace)' : 'Backup Restored (Merge)',
    message: `Restored ${restoredCount} portfolio${restoredCount !== 1 ? 's' : ''} and ${restoredPhotos} photo${restoredPhotos !== 1 ? 's' : ''}${renamedCount ? ` (${renamedCount} kept as copies)` : ''}.`,
    durationMs: 6000,
  });

  return {
    restoredCount,
    renamedCount,
    replacedCount,
    restoredPhotos,
    restoredIds,
    mode,
  };
}

/* ---------------- Optional Manual Folder Sync ---------------- */

export async function syncAllToFolder(dirHandle = null) {
  if (!isFileSystemAccessSupported()) {
    throw new Error('Direct folder sync requires a Chromium desktop browser. Use Export ZIP/JSON instead.');
  }
  const targetHandle = dirHandle || (await getSavedBackupDirectory());
  if (!targetHandle) {
    throw new Error('Please select a computer folder first.');
  }
  return exportBackupZip({
    portfolioIds: null,
    includePdf: false,
    dirHandle: targetHandle,
    useFolder: true,
  });
}

export async function getRecentBackups(limit = 15) {
  return getBackupLogs(limit);
}
