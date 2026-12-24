/**
 * Reusable Modal & Confirmation Dialog components.
 * Includes typed "DELETE" guard for Delete All My Data and safe Merge/Replace Restore modal.
 */

import { escapeHtml } from '../services/template-engine.js';

function closeModal(backdrop) {
  if (backdrop && backdrop.parentNode) {
    backdrop.remove();
  }
}

export function confirmDialog({
  title = 'Confirm Action',
  message = 'Are you sure you want to continue?',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  danger = false,
  extraButton = null,
}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    backdrop.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h3 class="modal-title">${escapeHtml(title)}</h3>
          <button type="button" class="toast-close" data-action="cancel" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body">
          <p style="margin:0">${escapeHtml(message)}</p>
        </div>
        <div class="modal-footer">
          ${extraButton ? `<button type="button" class="btn btn-secondary" data-action="extra">${escapeHtml(extraButton.label)}</button>` : ''}
          <button type="button" class="btn btn-secondary" data-action="cancel">${escapeHtml(cancelText)}</button>
          <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-action="confirm">${escapeHtml(confirmText)}</button>
        </div>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        closeModal(backdrop);
        resolve(false);
      }
    });

    backdrop.querySelectorAll('[data-action="cancel"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeModal(backdrop);
        resolve(false);
      });
    });

    const extraBtn = backdrop.querySelector('[data-action="extra"]');
    if (extraBtn && extraButton && typeof extraButton.onClick === 'function') {
      extraBtn.addEventListener('click', async () => {
        await extraButton.onClick();
      });
    }

    backdrop.querySelector('[data-action="confirm"]').addEventListener('click', () => {
      closeModal(backdrop);
      resolve(true);
    });

    document.body.appendChild(backdrop);
  });
}

/**
 * Two-step typed confirmation modal for deleting all student data.
 */
export function confirmTypedDeleteModal({
  title = 'Delete All My Data',
  summaryHtml = '',
  confirmWord = 'DELETE',
  onBackupFirst = null,
}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    backdrop.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h3 class="modal-title" style="color:var(--danger)">&#9888; ${escapeHtml(title)}</h3>
          <button type="button" class="toast-close" data-action="cancel" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body">
          <div style="margin-bottom:12px">${summaryHtml}</div>
          <p class="text-sm" style="margin:0 0 8px">
            This permanently erases all portfolios, uploaded photos, backup logs, and preferences stored in this browser. Files you already exported to your computer folder will not be affected.
          </p>
          <div class="field" style="margin-top:12px">
            <label for="typed-delete-input">Type <strong>${escapeHtml(confirmWord)}</strong> to confirm:</label>
            <input id="typed-delete-input" class="input" type="text" autocomplete="off" placeholder="${escapeHtml(confirmWord)}" />
          </div>
        </div>
        <div class="modal-footer">
          ${onBackupFirst ? `<button type="button" class="btn btn-secondary" data-action="backup">Download Backup ZIP First</button>` : ''}
          <button type="button" class="btn btn-secondary" data-action="cancel">Cancel</button>
          <button type="button" class="btn btn-danger" data-action="confirm" disabled>Permanently Delete All</button>
        </div>
      </div>
    `;

    const input = backdrop.querySelector('#typed-delete-input');
    const confirmBtn = backdrop.querySelector('[data-action="confirm"]');

    input.addEventListener('input', () => {
      confirmBtn.disabled = input.value.trim() !== confirmWord;
    });

    const backupBtn = backdrop.querySelector('[data-action="backup"]');
    if (backupBtn && onBackupFirst) {
      backupBtn.addEventListener('click', async () => {
        backupBtn.disabled = true;
        backupBtn.textContent = 'Creating Backup…';
        try {
          await onBackupFirst();
          backupBtn.textContent = 'Backup Downloaded';
        } catch {
          backupBtn.textContent = 'Download Backup ZIP First';
          backupBtn.disabled = false;
        }
      });
    }

    backdrop.querySelectorAll('[data-action="cancel"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeModal(backdrop);
        resolve(false);
      });
    });

    confirmBtn.addEventListener('click', () => {
      if (input.value.trim() !== confirmWord) return;
      closeModal(backdrop);
      resolve(true);
    });

    document.body.appendChild(backdrop);
    input.focus();
  });
}

/**
 * Safe Restore Options Modal: lets the user inspect backup contents and choose Merge or Replace.
 */
export function showRestoreOptionsModal(parsed, existingCount = 0) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    const names = parsed.items
      .slice(0, 5)
      .map((i) => escapeHtml(i.portfolio.personal.fullName || i.portfolio.title))
      .join(', ');
    const more = parsed.items.length > 5 ? ` +${parsed.items.length - 5} more` : '';
    const dateLabel = parsed.createdAt ? new Date(parsed.createdAt).toLocaleString() : 'Unknown date';

    backdrop.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h3 class="modal-title">Restore Backup</h3>
          <button type="button" class="toast-close" data-action="cancel" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body">
          <div class="restore-summary-box">
            <div><strong>Source:</strong> ${escapeHtml(parsed.sourceType.toUpperCase())} backup (${escapeHtml(parsed.scope)})</div>
            <div><strong>Portfolios found:</strong> ${parsed.items.length} (${names}${more})</div>
            <div><strong>Profile photos:</strong> ${parsed.photoCount}</div>
            <div><strong>Backup date:</strong> ${escapeHtml(dateLabel)}</div>
            ${parsed.warnings.length ? `<div style="color:var(--warning);margin-top:6px"><strong>Note:</strong> ${escapeHtml(parsed.warnings.join(' '))}</div>` : ''}
          </div>

          <label class="restore-option-card">
            <input type="radio" name="restore-mode" value="merge" checked />
            <div>
              <strong>Merge (Recommended &amp; Safe)</strong>
              <div class="text-xs text-muted">Keeps all ${existingCount} existing portfolio(s). If an ID matches, the backup is added as a "(Restored)" copy.</div>
            </div>
          </label>

          <label class="restore-option-card">
            <input type="radio" name="restore-mode" value="replace" />
            <div>
              <strong>Replace Existing</strong>
              <div class="text-xs text-muted">Updates portfolios with matching IDs using the backup versions.</div>
              <label style="display:flex;align-items:center;gap:6px;margin-top:8px;font-size:0.78rem;color:var(--danger);cursor:pointer">
                <input type="checkbox" id="replace-all-check" />
                <span>Also clear unrelated existing portfolios (full overwrite)</span>
              </label>
            </div>
          </label>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="cancel">Cancel</button>
          <button type="button" class="btn btn-primary" data-action="confirm">Restore Now</button>
        </div>
      </div>
    `;

    backdrop.querySelectorAll('[data-action="cancel"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeModal(backdrop);
        resolve(null);
      });
    });

    backdrop.querySelector('[data-action="confirm"]').addEventListener('click', () => {
      const mode = backdrop.querySelector('input[name="restore-mode"]:checked')?.value || 'merge';
      const replaceAllExisting = Boolean(backdrop.querySelector('#replace-all-check')?.checked);
      closeModal(backdrop);
      resolve({ mode, replaceAllExisting: mode === 'replace' && replaceAllExisting });
    });

    document.body.appendChild(backdrop);
  });
}

/**
 * Modal for Static Website Export options (ZIP folder or standalone single HTML file).
 */
export function showStaticExportModal({ portfolioName = 'My Portfolio', templateName = '', imageLabel = '' } = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    backdrop.innerHTML = `
      <div class="modal-card" style="max-width:540px">
        <div class="modal-head">
          <h3 class="modal-title">&#127760; Download as Static Website (HTML)</h3>
          <button type="button" class="toast-close" data-action="cancel" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body">
          <p class="text-sm" style="margin:0 0 10px">
            Export <strong>${escapeHtml(portfolioName)}</strong> as a completely independent, offline-ready website matching the <strong>${escapeHtml(templateName)}</strong> template — with no FolioCraft editor or dashboard included.
          </p>
          <div class="restore-summary-box">
            <div><strong>Includes:</strong> Responsive navigation, working contact &amp; social links, only non-empty sections, and print button.</div>
            <div><strong>Profile Image:</strong> ${escapeHtml(imageLabel)}</div>
          </div>

          <label class="restore-option-card">
            <input type="radio" name="static-export-format" value="zip" checked />
            <div>
              <strong>Complete Website Folder (ZIP) — Recommended</strong>
              <div class="text-xs text-muted">Contains <code>My-Portfolio/index.html</code>, <code>assets/style.css</code>, <code>assets/script.js</code>, profile image, <code>assets/project-images/</code>, and <code>README.txt</code>.</div>
            </div>
          </label>

          <label class="restore-option-card">
            <input type="radio" name="static-export-format" value="standalone" />
            <div>
              <strong>Single Standalone HTML File</strong>
              <div class="text-xs text-muted">One self-contained <code>.html</code> file with embedded CSS, JS, and image — ideal for emailing or quick sharing.</div>
            </div>
          </label>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="cancel">Cancel</button>
          <button type="button" class="btn btn-primary" data-action="confirm">Download Website</button>
        </div>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        closeModal(backdrop);
        resolve(null);
      }
    });

    backdrop.querySelectorAll('[data-action="cancel"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeModal(backdrop);
        resolve(null);
      });
    });

    backdrop.querySelector('[data-action="confirm"]').addEventListener('click', () => {
      const format = backdrop.querySelector('input[name="static-export-format"]:checked')?.value || 'zip';
      closeModal(backdrop);
      resolve(format);
    });

    document.body.appendChild(backdrop);
  });
}

/**
 * Informational modal for "Publish and Share Portfolio" when no cloud publisher is configured.
 */
export function showPublishInfoModal({ onExportZip } = {}) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  backdrop.innerHTML = `
    <div class="modal-card" style="max-width:520px">
      <div class="modal-head">
        <h3 class="modal-title">&#128640; Publish and Share Portfolio</h3>
        <button type="button" class="toast-close" data-action="close" aria-label="Close">&times;</button>
      </div>
      <div class="modal-body">
        <div class="restore-summary-box" style="margin-top:0">
          <strong>Local-Only Privacy Mode</strong>
          <div class="text-xs text-muted" style="margin-top:4px">
            Direct cloud publishing is not configured in FolioCraft so your personal details and photos are never sent to external servers automatically.
          </div>
        </div>
        <p class="text-sm" style="margin:0 0 8px"><strong>How to publish yourself for free:</strong></p>
        <ol class="text-sm" style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px">
          <li>Download your portfolio using <strong>Download as Static Website (HTML)</strong>.</li>
          <li>Extract the <code>My-Portfolio</code> folder.</li>
          <li>Upload it to a static host such as <strong>GitHub Pages</strong>, <strong>Netlify Drop</strong>, or <strong>Vercel</strong> to get a shareable link.</li>
        </ol>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-action="close">Close</button>
        ${onExportZip ? '<button type="button" class="btn btn-primary" data-action="export-zip">Download Static Website ZIP</button>' : ''}
      </div>
    </div>
  `;

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal(backdrop);
  });
  backdrop.querySelectorAll('[data-action="close"]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(backdrop));
  });
  const exportBtn = backdrop.querySelector('[data-action="export-zip"]');
  if (exportBtn && typeof onExportZip === 'function') {
    exportBtn.addEventListener('click', () => {
      closeModal(backdrop);
      onExportZip();
    });
  }

  document.body.appendChild(backdrop);
}
