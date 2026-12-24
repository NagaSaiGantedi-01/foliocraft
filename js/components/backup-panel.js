/**
 * Reusable Computer Folder & Backup Center Panel component.
 */

import {
  clearSavedBackupDirectory,
  getSavedBackupDirectory,
  isFileSystemAccessSupported,
  listBackupFilesInDirectory,
  pickBackupDirectory,
  pickFileViaInput,
  queryDirectoryPermission,
} from '../storage/filesystem-adapter.js';
import { getStorageEstimate } from '../storage/indexeddb-adapter.js';
import { isSyncToFolderEnabled, setSyncToFolderEnabled } from '../storage/prefs-store.js';
import {
  exportAllJSON,
  exportBackupZip,
  getRecentBackups,
  parseBackupFile,
  restoreFromParsedBackup,
  syncAllToFolder,
} from '../services/backup-service.js';
import { generatePortfolioPdfBlob } from '../services/export-service.js';
import { listPortfolios } from '../services/portfolio-service.js';
import { emitActivity } from '../services/status-service.js';
import { escapeHtml } from '../services/template-engine.js';
import { showRestoreOptionsModal } from './modal.js';

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function mountBackupPanel(containerId, { onDataChanged } = {}) {
  const host = document.getElementById(containerId);
  if (!host) return;

  async function render() {
    const fsSupported = isFileSystemAccessSupported();
    const dirHandle = await getSavedBackupDirectory();
    const perm = dirHandle ? await queryDirectoryPermission(dirHandle, 'readwrite') : 'none';
    const syncEnabled = isSyncToFolderEnabled();
    const estimate = await getStorageEstimate();
    const logs = await getRecentBackups(8);
    const portfolios = await listPortfolios();

    host.innerHTML = `
      <div class="card card-pad backup-panel" id="backup-section">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:12px">
          <div>
            <h2 style="font-size:1.18rem;margin-bottom:4px">Computer Folder Storage &amp; Backups</h2>
            <p class="text-sm text-muted" style="margin:0">
              Keep portable JSON, photo, and PDF backups on your computer. All processing stays 100% local.
            </p>
          </div>
          <span class="badge ${fsSupported ? 'badge-success' : 'badge-warning'}">
            ${fsSupported ? 'Direct Folder Access Ready' : 'Download Fallback Mode'}
          </span>
        </div>

        <div class="backup-grid">
          <!-- Folder Picker & Manual Sync Toggle -->
          <div class="backup-subcard">
            <strong>1. Preferred Backup Folder</strong>
            ${
              fsSupported
                ? `
                <div class="text-sm text-secondary">
                  ${
                    dirHandle
                      ? `Selected: <strong>${escapeHtml(dirHandle.name)}</strong> <span class="badge ${perm === 'granted' ? 'badge-success' : 'badge-neutral'}">${escapeHtml(perm)}</span>`
                      : 'No folder chosen yet. Select a folder on your computer to save backups directly.'
                  }
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px">
                  <button type="button" class="btn btn-sm btn-primary" id="bp-pick-folder">${dirHandle ? 'Change Folder' : 'Select Folder'}</button>
                  ${dirHandle ? '<button type="button" class="btn btn-sm btn-ghost" id="bp-clear-folder">Forget</button>' : ''}
                </div>
                <div class="toggle-row">
                  <div>
                    <div class="text-sm" style="font-weight:600">Manual Sync to Folder</div>
                    <div class="text-xs text-muted">Show quick Sync button (default is manual Backup/Export).</div>
                  </div>
                  <label class="switch" aria-label="Enable manual Sync to Folder toggle">
                    <input type="checkbox" id="bp-sync-toggle" ${syncEnabled ? 'checked' : ''} />
                    <span class="switch-slider"></span>
                  </label>
                </div>
                ${
                  syncEnabled
                    ? `<button type="button" class="btn btn-sm btn-secondary" id="bp-sync-now" ${!dirHandle || portfolios.length === 0 ? 'disabled' : ''}>&#128260; Sync All to Folder Now</button>`
                    : ''
                }
                `
                : `
                <p class="text-xs text-muted" style="margin:0">
                  Your browser does not support the File System Access API (available in desktop Chrome, Edge, and Opera). Exports automatically use standard browser downloads, and Restore uses the file picker.
                </p>
                `
            }
          </div>

          <!-- Export Backup -->
          <div class="backup-subcard">
            <strong>2. Export Backups (${portfolios.length} Portfolio${portfolios.length !== 1 ? 's' : ''})</strong>
            <p class="text-xs text-muted" style="margin:0">
              Complete ZIP includes <code>manifest.json</code>, every portfolio's JSON, uploaded photos, and generated PDFs.
            </p>
            <div style="display:flex;flex-direction:column;gap:8px">
              <button type="button" class="btn btn-sm btn-primary" id="bp-export-all-zip" ${portfolios.length === 0 ? 'disabled' : ''}>
                &#128230; Export Complete ZIP (with PDFs)
              </button>
              <button type="button" class="btn btn-sm btn-secondary" id="bp-export-all-json" ${portfolios.length === 0 ? 'disabled' : ''}>
                &#128196; Export All Data as JSON
              </button>
            </div>
            <div class="text-xs text-muted">
              Browser storage used: <strong>${estimate.supported ? formatBytes(estimate.usage) : 'Local IndexedDB'}</strong>
            </div>
          </div>

          <!-- Import & Restore -->
          <div class="backup-subcard">
            <strong>3. Import &amp; Restore</strong>
            <p class="text-xs text-muted" style="margin:0">
              Restore a previous <code>.zip</code> or <code>.json</code> backup. You will choose <strong>Merge</strong> or <strong>Replace</strong> before anything changes.
            </p>
            <div style="display:flex;flex-direction:column;gap:8px">
              <button type="button" class="btn btn-sm btn-secondary" id="bp-restore-file">
                &#128194; Choose ZIP or JSON File…
              </button>
              ${
                fsSupported && dirHandle
                  ? '<button type="button" class="btn btn-sm btn-ghost" id="bp-restore-folder">Scan Selected Folder</button>'
                  : ''
              }
            </div>
            <div id="bp-folder-files"></div>
          </div>
        </div>

        <div>
          <strong class="text-sm">Recent Backup &amp; Restore Activity</strong>
          ${
            logs.length === 0
              ? '<p class="text-xs text-muted" style="margin:6px 0 0">No backup or restore actions recorded yet.</p>'
              : `
                <div class="backup-log-list" style="margin-top:8px">
                  ${logs
                    .map(
                      (log) => `
                    <div class="backup-log-row">
                      <div>
                        <strong>${escapeHtml(log.filename || log.type)}</strong>
                        <span class="text-xs text-muted"> &middot; ${log.portfolioCount || 0} portfolio(s)${log.photoCount ? `, ${log.photoCount} photo(s)` : ''}</span>
                      </div>
                      <div style="display:flex;align-items:center;gap:8px">
                        <span class="badge badge-neutral">${escapeHtml(log.method || 'local')}</span>
                        <span class="text-xs text-muted">${escapeHtml(new Date(log.createdAt).toLocaleDateString())}</span>
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>
              `
          }
        </div>
      </div>
    `;

    // Wire events
    const pickBtn = host.querySelector('#bp-pick-folder');
    if (pickBtn) {
      pickBtn.addEventListener('click', async () => {
        try {
          const handle = await pickBackupDirectory();
          emitActivity({
            level: 'success',
            title: 'Backup Folder Connected',
            message: `Selected "${handle.name}" for local exports and backups.`,
          });
          await render();
        } catch (err) {
          if (err && err.name !== 'AbortError') {
            emitActivity({ level: 'error', title: 'Folder Selection Failed', message: err.message });
          }
        }
      });
    }

    const clearBtn = host.querySelector('#bp-clear-folder');
    if (clearBtn) {
      clearBtn.addEventListener('click', async () => {
        await clearSavedBackupDirectory();
        emitActivity({ level: 'info', title: 'Folder Disconnected', message: 'Forgot saved folder reference. Your files on disk remain untouched.' });
        await render();
      });
    }

    const syncToggle = host.querySelector('#bp-sync-toggle');
    if (syncToggle) {
      syncToggle.addEventListener('change', async () => {
        setSyncToFolderEnabled(syncToggle.checked);
        emitActivity({
          level: 'info',
          title: 'Sync Preference Updated',
          message: syncToggle.checked ? 'Manual Sync to Folder button enabled.' : 'Using manual Export / Backup buttons.',
        });
        await render();
      });
    }

    const syncNowBtn = host.querySelector('#bp-sync-now');
    if (syncNowBtn) {
      syncNowBtn.addEventListener('click', async () => {
        syncNowBtn.disabled = true;
        syncNowBtn.textContent = 'Syncing…';
        try {
          await syncAllToFolder(dirHandle);
          await render();
          if (typeof onDataChanged === 'function') await onDataChanged();
        } catch (err) {
          emitActivity({ level: 'error', title: 'Sync Failed', message: err.message });
          syncNowBtn.disabled = false;
          syncNowBtn.textContent = 'Sync All to Folder Now';
        }
      });
    }

    const exportZipBtn = host.querySelector('#bp-export-all-zip');
    if (exportZipBtn) {
      exportZipBtn.addEventListener('click', async () => {
        exportZipBtn.disabled = true;
        exportZipBtn.textContent = 'Building ZIP & PDFs…';
        try {
          await exportBackupZip({
            portfolioIds: null,
            includePdf: true,
            pdfGenerator: generatePortfolioPdfBlob,
            useFolder: true,
          });
          await render();
          if (typeof onDataChanged === 'function') await onDataChanged();
        } catch (err) {
          emitActivity({ level: 'error', title: 'Backup Failed', message: err.message });
          exportZipBtn.disabled = false;
          exportZipBtn.textContent = 'Export Complete ZIP (with PDFs)';
        }
      });
    }

    const exportJsonBtn = host.querySelector('#bp-export-all-json');
    if (exportJsonBtn) {
      exportJsonBtn.addEventListener('click', async () => {
        try {
          await exportAllJSON({ useFolder: true });
          await render();
          if (typeof onDataChanged === 'function') await onDataChanged();
        } catch (err) {
          emitActivity({ level: 'error', title: 'Export Failed', message: err.message });
        }
      });
    }

    async function handleRestoreFile(file) {
      try {
        const parsed = await parseBackupFile(file);
        const existing = await listPortfolios();
        const choice = await showRestoreOptionsModal(parsed, existing.length);
        if (!choice) return;
        await restoreFromParsedBackup(parsed, choice);
        await render();
        if (typeof onDataChanged === 'function') await onDataChanged();
      } catch (err) {
        emitActivity({ level: 'error', title: 'Restore Failed', message: err.message });
      }
    }

    const restoreBtn = host.querySelector('#bp-restore-file');
    if (restoreBtn) {
      restoreBtn.addEventListener('click', async () => {
        const files = await pickFileViaInput({ accept: '.zip,.json', multiple: false });
        if (files.length > 0) await handleRestoreFile(files[0]);
      });
    }

    const scanBtn = host.querySelector('#bp-restore-folder');
    if (scanBtn && dirHandle) {
      scanBtn.addEventListener('click', async () => {
        try {
          const files = await listBackupFilesInDirectory(dirHandle);
          const listHost = host.querySelector('#bp-folder-files');
          if (!files.length) {
            listHost.innerHTML = '<div class="text-xs text-muted">No .zip or .json backups found in that folder.</div>';
            return;
          }
          listHost.innerHTML = files
            .slice(0, 5)
            .map(
              (f, idx) => `
              <button type="button" class="btn btn-sm btn-ghost" style="width:100%;justify-content:space-between;margin-top:4px" data-folder-file="${idx}">
                <span style="overflow:hidden;text-overflow:ellipsis">${escapeHtml(f.name)}</span>
                <span class="text-xs text-muted">${formatBytes(f.size)}</span>
              </button>
            `
            )
            .join('');
          listHost.querySelectorAll('[data-folder-file]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const target = files[Number(btn.dataset.folderFile)];
              if (target) handleRestoreFile(target.file);
            });
          });
        } catch (err) {
          emitActivity({ level: 'error', title: 'Folder Scan Failed', message: err.message });
        }
      });
    }
  }

  await render();
  return { refresh: render };
}
