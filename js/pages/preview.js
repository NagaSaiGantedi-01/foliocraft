/**
 * Portfolio Preview & Export Controller (preview.html)
 * Live template switching, quick-edit drawer, Print, Download PDF, JSON export, ZIP backup.
 */

import { ACCENT_PRESETS, AUTO_SAVE_DEBOUNCE_MS, TEMPLATES } from '../config/constants.js';
import { createSamplePortfolio } from '../config/sample-data.js';
import { mountNavbar, mountSavePill } from '../components/navbar.js';
import { initToastListener } from '../components/toast.js';
import { showPublishInfoModal, showStaticExportModal } from '../components/modal.js';
import { setActivePortfolioId } from '../storage/prefs-store.js';
import { createObjectUrl, getAvatarById, revokeObjectUrl } from '../services/media-service.js';
import {
  createPortfolio,
  getOrPickActivePortfolio,
  getPortfolio,
  getPortfolioPhotoAsset,
  listPortfolios,
  savePortfolio,
} from '../services/portfolio-service.js';
import { exportBackupZip, exportPortfolioJSON } from '../services/backup-service.js';
import {
  downloadPdfFromElement,
  generatePortfolioPdfBlob,
  printPortfolio,
} from '../services/export-service.js';
import { exportStandaloneHtml, exportStaticWebsiteZip } from '../services/static-export-service.js';
import {
  ensureTemplateStylesheet,
  escapeHtml,
  getTemplateMeta,
  renderPortfolioHTML,
} from '../services/template-engine.js';
import { emitActivity, emitSaveStatus } from '../services/status-service.js';

let portfolio = null;
let photoUrl = null;
let saveTimer = null;

function setPhoto(blob) {
  if (photoUrl) {
    revokeObjectUrl(photoUrl);
    photoUrl = null;
  }
  if (blob) photoUrl = createObjectUrl(blob);
}

function scheduleSave() {
  emitSaveStatus('saving', 'Saving locally…');
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      portfolio = await savePortfolio(portfolio, { emitStatus: true });
    } catch (err) {
      emitSaveStatus('failed', err.message);
    }
  }, AUTO_SAVE_DEBOUNCE_MS);
}

function renderSheet() {
  const sheet = document.getElementById('pv-sheet');
  ensureTemplateStylesheet(portfolio.templateId);
  sheet.innerHTML = renderPortfolioHTML(portfolio, { photoUrl });
  document.getElementById('pv-template-select').value = portfolio.templateId;
  document.getElementById('pv-full-edit-link').href = `builder.html?id=${encodeURIComponent(portfolio.id)}`;
  document.title = `${portfolio.personal.fullName || portfolio.title} — FolioCraft Preview`;
}

function syncQuickEdit() {
  document.getElementById('qe-fullName').value = portfolio.personal.fullName || '';
  document.getElementById('qe-headline').value = portfolio.personal.headline || '';
  document.getElementById('qe-email').value = portfolio.personal.email || '';
  document.getElementById('qe-summary').value = portfolio.personal.summary || '';
  document.querySelectorAll('#qe-image-mode button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === portfolio.imageMode);
  });
  document.querySelectorAll('#qe-accent-row .accent-swatch').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.color.toLowerCase() === String(portfolio.accentColor).toLowerCase());
  });
}

async function init() {
  mountNavbar('preview');
  initToastListener();
  mountSavePill('pv-save-pill');

  const pfSelect = document.getElementById('pv-portfolio-select');
  const tmplSelect = document.getElementById('pv-template-select');
  const accentRow = document.getElementById('qe-accent-row');

  tmplSelect.innerHTML = TEMPLATES.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join('');
  accentRow.innerHTML = ACCENT_PRESETS.map(
    (a) => `<button type="button" class="accent-swatch" data-color="${escapeHtml(a.value)}" style="background:${escapeHtml(a.value)}" title="${escapeHtml(a.name)}" aria-label="${escapeHtml(a.name)}"></button>`
  ).join('');

  let all = await listPortfolios({ sortBy: 'updatedAt' });
  const params = new URLSearchParams(window.location.search);
  const requestedId = params.get('id');

  if (requestedId) {
    portfolio = await getPortfolio(requestedId);
  }
  if (!portfolio) {
    portfolio = await getOrPickActivePortfolio();
  }
  if (!portfolio) {
    // Provide a smooth first-time experience if Preview is opened before creating one
    const sheet = document.getElementById('pv-sheet');
    sheet.innerHTML = `
      <div class="empty-state" style="margin:60px 40px;border:none;box-shadow:none">
        <div class="empty-state-icon">&#10024;</div>
        <h2 style="margin-bottom:8px">No portfolio to preview yet</h2>
        <p class="text-sm text-muted" style="margin:0 0 18px">Create your student portfolio or load a sample profile to preview all 6 templates.</p>
        <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
          <a href="builder.html" class="btn btn-primary">+ Create Portfolio</a>
          <button type="button" class="btn btn-secondary" id="pv-load-sample-empty">Load Sample Profile</button>
        </div>
      </div>
    `;
    document.getElementById('pv-load-sample-empty').addEventListener('click', async () => {
      const sample = await createPortfolio(createSamplePortfolio());
      window.location.href = `preview.html?id=${encodeURIComponent(sample.id)}`;
    });
    return;
  }

  setActivePortfolioId(portfolio.id);

  pfSelect.innerHTML = all
    .map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === portfolio.id ? 'selected' : ''}>${escapeHtml(p.title)}</option>`)
    .join('');

  const asset = await getPortfolioPhotoAsset(portfolio);
  if (asset && asset.blob) setPhoto(asset.blob);

  renderSheet();
  syncQuickEdit();

  // Switch between multiple portfolios
  pfSelect.addEventListener('change', () => {
    window.location.href = `preview.html?id=${encodeURIComponent(pfSelect.value)}`;
  });

  // Switch template live
  tmplSelect.addEventListener('change', () => {
    const next = tmplSelect.value;
    const meta = TEMPLATES.find((t) => t.id === next);
    portfolio.templateId = next;
    if (meta) portfolio.accentColor = meta.defaultAccent;
    syncQuickEdit();
    renderSheet();
    scheduleSave();
  });

  // Quick-Edit drawer toggle
  const wrap = document.getElementById('pv-wrap');
  document.getElementById('pv-quick-edit-btn').addEventListener('click', () => {
    wrap.classList.toggle('drawer-open');
  });
  document.getElementById('pv-drawer-close').addEventListener('click', () => {
    wrap.classList.remove('drawer-open');
  });

  ['fullName', 'headline', 'email', 'summary'].forEach((field) => {
    document.getElementById(`qe-${field}`).addEventListener('input', (e) => {
      portfolio.personal[field] = e.target.value;
      renderSheet();
      scheduleSave();
    });
  });

  document.querySelectorAll('#qe-image-mode button').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.mode === 'photo' && !photoUrl) {
        emitActivity({ level: 'info', title: 'No Uploaded Photo', message: 'Upload a photo in the Full Editor first.' });
        return;
      }
      portfolio.imageMode = btn.dataset.mode;
      syncQuickEdit();
      renderSheet();
      scheduleSave();
    });
  });

  document.querySelectorAll('#qe-accent-row .accent-swatch').forEach((btn) => {
    btn.addEventListener('click', () => {
      portfolio.accentColor = btn.dataset.color;
      syncQuickEdit();
      renderSheet();
      scheduleSave();
    });
  });

  // Export & Print actions
  document.getElementById('pv-print-btn').addEventListener('click', () => printPortfolio());

  document.getElementById('pv-pdf-btn').addEventListener('click', async () => {
    const btn = document.getElementById('pv-pdf-btn');
    btn.disabled = true;
    btn.textContent = 'Generating…';
    try {
      const target = document.querySelector('#pv-sheet .pf-doc') || document.getElementById('pv-sheet');
      await downloadPdfFromElement(target, portfolio);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '&#11015; Download PDF';
    }
  });

  async function runStaticZipExport() {
    const staticBtn = document.getElementById('pv-static-btn');
    staticBtn.disabled = true;
    staticBtn.textContent = 'Packaging Website…';
    try {
      await exportStaticWebsiteZip(portfolio, { useFolder: true });
    } catch (err) {
      emitActivity({ level: 'error', title: 'Static Export Failed', message: err.message });
    } finally {
      staticBtn.disabled = false;
      staticBtn.innerHTML = '&#127760; Download as Static Website (HTML)';
    }
  }

  document.getElementById('pv-static-btn').addEventListener('click', async () => {
    const meta = getTemplateMeta(portfolio.templateId);
    const imageLabel =
      portfolio.imageMode === 'none'
        ? 'No image (clean text-only header)'
        : portfolio.imageMode === 'photo' && photoUrl
          ? 'Uploaded profile photo (preserved locally)'
          : `Built-in avatar (${getAvatarById(portfolio.avatarId).label})`;

    const choice = await showStaticExportModal({
      portfolioName: portfolio.personal.fullName || portfolio.title,
      templateName: meta.name,
      imageLabel,
    });
    if (!choice) return;

    if (choice === 'zip') {
      await runStaticZipExport();
    } else if (choice === 'standalone') {
      const staticBtn = document.getElementById('pv-static-btn');
      staticBtn.disabled = true;
      staticBtn.textContent = 'Building HTML…';
      try {
        await exportStandaloneHtml(portfolio, { useFolder: true });
      } catch (err) {
        emitActivity({ level: 'error', title: 'Standalone Export Failed', message: err.message });
      } finally {
        staticBtn.disabled = false;
        staticBtn.innerHTML = '&#127760; Download as Static Website (HTML)';
      }
    }
  });

  document.getElementById('pv-publish-btn').addEventListener('click', () => {
    showPublishInfoModal({
      onExportZip: runStaticZipExport,
    });
  });

  document.getElementById('pv-json-btn').addEventListener('click', async () => {
    try {
      await exportPortfolioJSON(portfolio.id, { useFolder: true });
    } catch (err) {
      emitActivity({ level: 'error', title: 'JSON Export Failed', message: err.message });
    }
  });

  document.getElementById('pv-zip-btn').addEventListener('click', async () => {
    const btn = document.getElementById('pv-zip-btn');
    btn.disabled = true;
    btn.textContent = 'Zipping…';
    try {
      await exportBackupZip({
        portfolioIds: [portfolio.id],
        includePdf: true,
        pdfGenerator: generatePortfolioPdfBlob,
        useFolder: true,
      });
    } catch (err) {
      emitActivity({ level: 'error', title: 'ZIP Backup Failed', message: err.message });
    } finally {
      btn.disabled = false;
      btn.textContent = 'Backup ZIP';
    }
  });

  window.addEventListener('beforeunload', () => {
    if (photoUrl) revokeObjectUrl(photoUrl);
  });
}

init();
