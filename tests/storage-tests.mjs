/**
 * Automated Storage Layer, JSON Export/Import & ZIP Backup/Restore Test Suite.
 * Run with: node tests/storage-tests.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { installIndexedDBShim } from './indexeddb-shim.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// Install IndexedDB shim for Node testing
installIndexedDBShim();

// Minimal localStorage shim for testing preference separation
const lsMap = new Map();
globalThis.localStorage = {
  getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
  setItem: (k, v) => lsMap.set(k, String(v)),
  removeItem: (k) => lsMap.delete(k),
  clear: () => lsMap.clear(),
  get length() { return lsMap.size; },
  key: (i) => Array.from(lsMap.keys())[i] ?? null,
};

// Load the REAL local vendored JSZip bundle
const jszipCode = fs.readFileSync(path.join(ROOT, 'js/vendor/jszip.min.js'), 'utf8');
const jszipContext = {
  module: { exports: {} },
  exports: {},
  setTimeout,
  clearTimeout,
  setImmediate,
  clearImmediate,
  Uint8Array,
  ArrayBuffer,
  Blob,
  Promise,
  console,
};
vm.createContext(jszipContext);
vm.runInContext(jszipCode, jszipContext);
const JSZip = jszipContext.JSZip || jszipContext.module.exports;
assert.ok(JSZip, 'Local js/vendor/jszip.min.js must load cleanly');
globalThis.JSZip = JSZip;

// Import application modules
const { createSamplePortfolio, createEmptyPortfolio } = await import('../js/config/sample-data.js');
const { HANDLE_KEYS, PREF_KEYS } = await import('../js/config/constants.js');
const idb = await import('../js/storage/indexeddb-adapter.js');
const prefs = await import('../js/storage/prefs-store.js');
const fsAdapter = await import('../js/storage/filesystem-adapter.js');
const pfService = await import('../js/services/portfolio-service.js');
const backupService = await import('../js/services/backup-service.js');
const statusService = await import('../js/services/status-service.js');

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, passed: true });
    console.log(`  PASS  ${name}`);
  } catch (err) {
    results.push({ name, passed: false, err });
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err.stack || err.message}`);
  }
}

console.log('\n=== Student Portfolio Generator — Storage, JSON & ZIP Tests ===\n');

let pf1, pf2, pf3;
const samplePhotoBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const samplePhotoBlob = new Blob([samplePhotoBytes], { type: 'image/jpeg' });

await test('1. IndexedDB opens and saves multiple portfolios + auto-save status transitions', async () => {
  const seenStates = [];
  const unsub = statusService.onSaveStatus((s) => seenStates.push(s.state));

  pf1 = await pfService.createPortfolio(createSamplePortfolio({ title: 'Aarav Main Portfolio' }));
  pf2 = await pfService.createPortfolio(
    createEmptyPortfolio({
      title: 'Maya Design Portfolio',
      templateId: 'creative',
      imageMode: 'none',
      personal: {
        fullName: 'Maya Nair',
        headline: 'UI/UX Student Designer',
        email: 'maya.nair@example.edu',
        phone: '+91 90000 11111',
        location: 'Kochi, India',
        summary: 'Design student crafting accessible digital products.',
        website: '',
        github: '',
        linkedin: '',
      },
      languages: [{ id: 'lang_1', name: 'English', proficiency: 'Fluent' }],
      interests: ['Sketching', 'Typography'],
    })
  );
  unsub();

  assert.ok(seenStates.includes('saving'), 'Should emit saving state');
  assert.ok(seenStates.includes('saved'), 'Should emit saved state');

  const all = await pfService.listPortfolios();
  assert.equal(all.length, 2, 'Should store 2 distinct portfolios');
  assert.equal(prefs.getActivePortfolioId(), pf2.id, 'localStorage should track only active ID preference');
  assert.equal(lsMap.has(pf1.id), false, 'Full portfolio data must NOT be written into localStorage');
});

await test('2. IndexedDB stores and retrieves binary profile photo Blob', async () => {
  const asset = await pfService.savePhotoBlob(pf1.id, samplePhotoBlob, {
    mimeType: 'image/jpeg',
    filename: 'aarav.jpg',
  });
  pf1 = await pfService.updatePortfolio(pf1.id, {
    imageMode: 'photo',
    photoAssetId: asset.id,
  });

  const retrieved = await pfService.getPortfolioPhotoAsset(pf1);
  assert.ok(retrieved && retrieved.blob, 'Photo asset blob should be retrieved');
  const bytes = new Uint8Array(await retrieved.blob.arrayBuffer());
  assert.deepEqual(bytes, samplePhotoBytes, 'Stored photo bytes must match uploaded bytes');
});

await test('3. IndexedDB retrieve, search, sort & update operations (incl. Languages & Interests)', async () => {
  const fetched = await pfService.getPortfolio(pf1.id);
  assert.equal(fetched.personal.fullName, 'Aarav Sharma');
  assert.equal(fetched.languages.length, 3);
  assert.equal(fetched.interests.length, 5);

  const updated = await pfService.updatePortfolio(pf1.id, {
    title: 'Aarav Updated Portfolio',
    interests: [...fetched.interests, 'Robotics'],
  });
  assert.equal(updated.title, 'Aarav Updated Portfolio');
  assert.equal(updated.interests.length, 6);
  pf1 = updated;

  const bySearch = await pfService.listPortfolios({ search: 'maya' });
  assert.equal(bySearch.length, 1);
  assert.equal(bySearch[0].personal.fullName, 'Maya Nair');
});

await test('4. IndexedDB persistence simulation (close DB & reopen)', async () => {
  idb.closeDB();
  const reopened = await pfService.listPortfolios();
  assert.equal(reopened.length, 2, 'Both portfolios must persist after closing and reopening DB');
  const photo = await pfService.getPortfolioPhotoAsset(reopened.find((p) => p.id === pf1.id));
  assert.ok(photo, 'Photo blob must persist across DB reopen');
});

await test('5. Duplicate portfolio clones record AND linked photo Blob', async () => {
  pf3 = await pfService.duplicatePortfolio(pf1.id);
  assert.notEqual(pf3.id, pf1.id);
  assert.ok(pf3.title.includes('(Copy)'));
  assert.notEqual(pf3.photoAssetId, pf1.photoAssetId);
  const clonedAsset = await pfService.getPortfolioPhotoAsset(pf3);
  assert.ok(clonedAsset, 'Duplicated portfolio must have its own photo asset');
  assert.equal(clonedAsset.portfolioId, pf3.id);
});

await test('6. Validation flags missing required fields cleanly', async () => {
  const bad = pfService.validatePortfolio(createEmptyPortfolio({ personal: { fullName: '', email: 'not-an-email' } }));
  assert.equal(bad.valid, false);
  assert.equal(bad.errors.length, 2);

  const good = pfService.validatePortfolio(pf1);
  assert.equal(good.valid, true);
});

await test('7. JSON export (single with embedded photo) & import parse + validation', async () => {
  const payload = await backupService.buildPortfolioJsonPayload(pf1.id, { includePhotoDataUrl: true });
  assert.equal(payload.type, 'single-json');
  assert.equal(payload.portfolios.length, 1);
  assert.ok(payload.portfolios[0].photo.dataUrl.startsWith('data:image/jpeg;base64,'), 'Photo should be embedded in JSON');

  const jsonBlob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  Object.defineProperty(jsonBlob, 'name', { value: 'aarav_portfolio.json' });

  const parsed = await backupService.parseBackupFile(jsonBlob);
  assert.equal(parsed.sourceType, 'json');
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.photoCount, 1);
  assert.equal(parsed.items[0].portfolio.personal.fullName, 'Aarav Sharma');

  const restoredBytes = new Uint8Array(await parsed.items[0].photo.blob.arrayBuffer());
  assert.deepEqual(restoredBytes, samplePhotoBytes, 'Decoded JSON photo bytes must match original');

  // Reject malformed JSON
  const badBlob = new Blob(['{not valid json'], { type: 'application/json' });
  Object.defineProperty(badBlob, 'name', { value: 'bad.json' });
  await assert.rejects(() => backupService.parseBackupFile(badBlob), /not valid JSON/i);
});

await test('8. Single portfolio ZIP backup contains manifest, JSON, photo & PDF', async () => {
  const fakePdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]); // %PDF-1.4
  const { zipBlob, manifest } = await backupService.createBackupZipBlob({
    portfolioIds: [pf1.id],
    includePdf: true,
    pdfGenerator: async () => new Blob([fakePdfBytes], { type: 'application/pdf' }),
    JSZipCtor: JSZip,
  });

  assert.equal(manifest.scope, 'single');
  assert.equal(manifest.portfolioCount, 1);
  assert.equal(manifest.photoCount, 1);
  assert.equal(manifest.pdfCount, 1);

  const loaded = await JSZip.loadAsync(await zipBlob.arrayBuffer());
  const entry = manifest.entries[0];
  assert.ok(loaded.file('manifest.json'), 'ZIP must contain manifest.json');
  assert.ok(loaded.file(entry.files.json), 'ZIP must contain portfolio.json');
  assert.ok(loaded.file(entry.files.photo), 'ZIP must contain photo file');
  assert.ok(loaded.file(entry.files.pdf), 'ZIP must contain portfolio.pdf');
});

await test('9. Complete ALL-portfolios ZIP backup & safe MERGE restore', async () => {
  const { zipBlob, manifest } = await backupService.createBackupZipBlob({
    portfolioIds: null,
    includePdf: true,
    pdfGenerator: async () => new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], { type: 'application/pdf' }),
    JSZipCtor: JSZip,
  });
  assert.equal(manifest.scope, 'all');
  assert.equal(manifest.portfolioCount, 3);
  assert.equal(manifest.photoCount, 2); // pf1 and cloned pf3

  Object.defineProperty(zipBlob, 'name', { value: 'StudentPortfolios_Backup.zip' });
  const parsed = await backupService.parseBackupFile(zipBlob, { JSZipCtor: JSZip });
  assert.equal(parsed.sourceType, 'zip');
  assert.equal(parsed.items.length, 3);
  assert.equal(parsed.photoCount, 2);

  // MERGE restore while all 3 IDs already exist -> should keep originals and create 3 "(Restored)" copies!
  const mergeRes = await backupService.restoreFromParsedBackup(parsed, { mode: 'merge' });
  assert.equal(mergeRes.restoredCount, 3);
  assert.equal(mergeRes.renamedCount, 3);
  assert.equal(mergeRes.restoredPhotos, 2);

  const afterMerge = await pfService.listPortfolios();
  assert.equal(afterMerge.length, 6, 'Merge must keep all 3 originals and add 3 restored copies');
  assert.ok(afterMerge.some((p) => p.title.includes('(Restored)')), 'Colliding merge items must be suffixed');
});

await test('10. Safe REPLACE restore (full overwrite preserves saved folder handle)', async () => {
  const mockDirHandle = {
    _mockHandle: true,
    name: 'MyBackups',
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
  };
  await idb.saveHandle(HANDLE_KEYS.BACKUP_DIR, mockDirHandle);

  const { zipBlob } = await backupService.createBackupZipBlob({
    portfolioIds: [pf1.id, pf2.id],
    includePdf: false,
    JSZipCtor: JSZip,
  });
  Object.defineProperty(zipBlob, 'name', { value: 'TwoPortfolios.zip' });
  const parsed = await backupService.parseBackupFile(zipBlob, { JSZipCtor: JSZip });

  const replaceRes = await backupService.restoreFromParsedBackup(parsed, {
    mode: 'replace',
    replaceAllExisting: true,
  });
  assert.equal(replaceRes.restoredCount, 2);
  assert.equal(replaceRes.restoredPhotos, 1);

  const afterReplace = await pfService.listPortfolios();
  assert.equal(afterReplace.length, 2, 'Replace-all must leave exact backup set');
  const handleStillThere = await idb.getHandle(HANDLE_KEYS.BACKUP_DIR);
  assert.equal(handleStillThere.name, 'MyBackups', 'Folder handle must survive replace-all restore');
});

await test('11. FileSystem Adapter writes to folder when supported and throws/falls back safely', async () => {
  const writtenFiles = new Map();
  const mockWritable = (name) => ({
    write: async (content) => writtenFiles.set(name, content),
    close: async () => {},
  });
  const mockDir = {
    name: 'StudentFolder',
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
    getFileHandle: async (name) => ({ createWritable: async () => mockWritable(name) }),
  };

  globalThis.showDirectoryPicker = async () => mockDir;
  assert.equal(fsAdapter.isFileSystemAccessSupported(), true);

  const res = await fsAdapter.saveFileSmart({
    filename: 'test.json',
    blob: new Blob(['{"ok":true}'], { type: 'application/json' }),
    dirHandle: mockDir,
    useFolder: true,
  });
  assert.equal(res.method, 'folder');
  assert.equal(res.folderName, 'StudentFolder');
  assert.equal(writtenFiles.has('test.json'), true);

  delete globalThis.showDirectoryPicker;
  assert.equal(fsAdapter.isFileSystemAccessSupported(), false);
});

await test('12. Backup reminder triggers when never backed up & clears when updated', async () => {
  prefs.removePref(PREF_KEYS.LAST_BACKUP_AT);
  const remind1 = await pfService.getBackupReminderState();
  assert.equal(remind1.shouldRemind, true);
  assert.equal(remind1.reason, 'never-backed-up');

  prefs.setLastBackupAt(new Date().toISOString());
  const remind2 = await pfService.getBackupReminderState();
  assert.equal(remind2.shouldRemind, false);
});

await test('13. Delete single portfolio removes its linked photo assets atomically', async () => {
  const pf1AssetId = (await pfService.getPortfolio(pf1.id)).photoAssetId;
  await pfService.deletePortfolio(pf1.id);

  assert.equal(await pfService.getPortfolio(pf1.id), null);
  assert.equal(await idb.getAsset(pf1AssetId), null, 'Linked photo blob must be deleted with portfolio');

  const remaining = await pfService.listPortfolios();
  assert.equal(remaining.length, 1);
});

await test('14. Delete All My Data wipes IndexedDB stores AND localStorage preferences', async () => {
  await pfService.deleteAllData();
  const remaining = await pfService.listPortfolios();
  const assets = await idb.getAllAssets();
  const logs = await idb.getBackupLogs();
  assert.equal(remaining.length, 0);
  assert.equal(assets.length, 0);
  assert.equal(logs.length, 0);
  assert.equal(prefs.getActivePortfolioId(), null);
  assert.equal(prefs.getLastBackupAt(), null);
});

const failed = results.filter((r) => !r.passed);
console.log(`\n=== Results: ${results.length - failed.length}/${results.length} passed ===\n`);
if (failed.length > 0) {
  process.exit(1);
}
