/**
 * My Portfolios Dashboard Controller (dashboard.html)
 */

import { TEMPLATES } from '../config/constants.js';
import { createSamplePortfolio } from '../config/sample-data.js';
import { mountBackupReminder, mountFooter, mountNavbar } from '../components/navbar.js';
import { initToastListener } from '../components/toast.js';
import { confirmDialog, confirmTypedDeleteModal } from '../components/modal.js';
import { renderPortfolioCard } from '../components/portfolio-card.js';
import { mountBackupPanel } from '../components/backup-panel.js';
import { createObjectUrl, revokeObjectUrl } from '../services/media-service.js';
import {
  createPortfolio,
  deleteAllData,
  deletePortfolio,
  duplicatePortfolio,
  getAllPhotoAssets,
  getPortfolioPhotoAsset,
  listPortfolios,
} from '../services/portfolio-service.js';
import { exportBackupZip, exportPortfolioJSON } from '../services/backup-service.js';
import { generatePortfolioPdfBlob } from '../services/export-service.js';
import { emitActivity } from '../services/status-service.js';

let activeObjectUrls = [];
let backupPanelCtrl = null;

function revokeAllUrls() {
  activeObjectUrls.forEach(revokeObjectUrl);
  activeObjectUrls = [];
}

async function init() {
  mountNavbar('dashboard');
  mountFooter();
  initToastListener();

  const searchInput = document.getElementById('dash-search');
  const filterSelect = document.getElementById('dash-template-filter');
  const sortSelect = document.getElementById('dash-sort');
  const gridRoot = document.getElementById('dash-grid-root');

  // Populate template filter dropdown
  for (const t of TEMPLATES) {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = t.name;
    filterSelect.appendChild(opt);
  }

  async function refreshGrid() {
    revokeAllUrls();
    const list = await listPortfolios({
      search: searchInput.value,
      templateFilter: filterSelect.value,
      sortBy: sortSelect.value,
    });

    if (list.length === 0) {
      gridRoot.innerHTML = `
        <div class="empty-state" style="grid-column:1 / -1">
          <div class="empty-state-icon">&#128196;</div>
          <h3 style="margin-bottom:6px">No portfolios found</h3>
          <p class="text-sm text-muted" style="margin:0 0 16px">Create a new student portfolio, load a sample profile, or restore a backup from your computer.</p>
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
            <button type="button" class="btn btn-primary" id="empty-new-btn">+ Create Portfolio</button>
            <button type="button" class="btn btn-secondary" id="empty-sample-btn">Load Sample</button>
          </div>
        </div>
      `;
      gridRoot.querySelector('#empty-new-btn').addEventListener('click', handleCreateNew);
      gridRoot.querySelector('#empty-sample-btn').addEventListener('click', handleCreateSample);
      return;
    }

    const htmlParts = [];
    for (const pf of list) {
      let photoUrl = null;
      if (pf.imageMode === 'photo' && pf.photoAssetId) {
        const asset = await getPortfolioPhotoAsset(pf);
        if (asset && asset.blob) {
          photoUrl = createObjectUrl(asset.blob);
          if (photoUrl) activeObjectUrls.push(photoUrl);
        }
      }
      htmlParts.push(renderPortfolioCard(pf, photoUrl));
    }
    gridRoot.innerHTML = htmlParts.join('');
    bindCardActions();
  }

  function bindCardActions() {
    gridRoot.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        const action = btn.dataset.action;

        try {
          if (action === 'duplicate') {
            await duplicatePortfolio(id);
            emitActivity({ level: 'success', title: 'Portfolio Duplicated', message: 'A copy was saved locally.' });
            await refreshAll();
          } else if (action === 'export-json') {
            await exportPortfolioJSON(id, { useFolder: true });
            await refreshAll();
          } else if (action === 'export-zip') {
            btn.disabled = true;
            btn.textContent = '…';
            await exportBackupZip({
              portfolioIds: [id],
              includePdf: true,
              pdfGenerator: generatePortfolioPdfBlob,
              useFolder: true,
            });
            await refreshAll();
          } else if (action === 'delete') {
            const ok = await confirmDialog({
              title: 'Delete Portfolio?',
              message: 'This permanently deletes this portfolio and its uploaded photo from your browser storage. Exported backups in your computer folder are not affected.',
              confirmText: 'Delete Portfolio',
              danger: true,
              extraButton: {
                label: 'Backup ZIP First',
                onClick: async () => {
                  await exportBackupZip({
                    portfolioIds: [id],
                    includePdf: true,
                    pdfGenerator: generatePortfolioPdfBlob,
                    useFolder: true,
                  });
                },
              },
            });
            if (!ok) return;
            await deletePortfolio(id);
            emitActivity({ level: 'info', title: 'Portfolio Deleted', message: 'Removed from local IndexedDB storage.' });
            await refreshAll();
          }
        } catch (err) {
          emitActivity({ level: 'error', title: 'Action Failed', message: err.message });
          btn.disabled = false;
        }
      });
    });
  }

  async function refreshAll() {
    await refreshGrid();
    if (backupPanelCtrl) await backupPanelCtrl.refresh();
    await mountBackupReminder('dash-reminder-root');
  }

  async function handleCreateNew() {
    const pf = await createPortfolio({ title: 'Untitled Portfolio' });
    window.location.href = `builder.html?id=${encodeURIComponent(pf.id)}`;
  }

  async function handleCreateSample() {
    await createPortfolio(createSamplePortfolio());
    emitActivity({ level: 'success', title: 'Sample Added', message: 'Loaded sample student portfolio into IndexedDB.' });
    await refreshAll();
  }

  document.getElementById('dash-new-btn').addEventListener('click', handleCreateNew);
  document.getElementById('dash-sample-btn').addEventListener('click', handleCreateSample);

  searchInput.addEventListener('input', refreshGrid);
  filterSelect.addEventListener('change', refreshGrid);
  sortSelect.addEventListener('change', refreshGrid);

  document.getElementById('dash-delete-all-btn').addEventListener('click', async () => {
    const portfolios = await listPortfolios();
    const assets = await getAllPhotoAssets();
    if (portfolios.length === 0 && assets.length === 0) {
      emitActivity({ level: 'info', title: 'Already Empty', message: 'There is no saved student data to delete.' });
      return;
    }

    const confirmed = await confirmTypedDeleteModal({
      title: 'Delete All My Data',
      summaryHtml: `<div class="restore-summary-box" style="margin:0"><strong>To be erased:</strong> ${portfolios.length} portfolio(s) and ${assets.length} uploaded photo(s), plus backup logs and UI preferences.</div>`,
      confirmWord: 'DELETE',
      onBackupFirst: async () => {
        await exportBackupZip({
          portfolioIds: null,
          includePdf: true,
          pdfGenerator: generatePortfolioPdfBlob,
          useFolder: true,
        });
      },
    });

    if (!confirmed) return;

    await deleteAllData();
    emitActivity({
      level: 'info',
      title: 'All Browser Data Deleted',
      message: 'IndexedDB and localStorage preferences have been completely cleared.',
    });
    await refreshAll();
  });

  backupPanelCtrl = await mountBackupPanel('backup-panel-root', {
    onDataChanged: async () => {
      await refreshGrid();
      await mountBackupReminder('dash-reminder-root');
    },
  });

  await refreshGrid();
  await mountBackupReminder('dash-reminder-root', {
    onBackupClick: () => {
      document.getElementById('bp-export-all-zip')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },
  });

  window.addEventListener('beforeunload', revokeAllUrls);
}

init();
