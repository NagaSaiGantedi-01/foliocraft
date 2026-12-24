/**
 * Reusable Navbar, Footer, Save Pill & Backup Reminder Banner components.
 */

import { APP_NAME } from '../config/constants.js';
import { applySavedTheme, getTheme, setTheme } from '../storage/prefs-store.js';
import { onSaveStatus } from '../services/status-service.js';
import { dismissBackupReminder, getBackupReminderState } from '../services/portfolio-service.js';
import { escapeHtml } from '../services/template-engine.js';

export function mountNavbar(activePage = 'home') {
  applySavedTheme();
  const host = document.getElementById('navbar-root');
  if (!host) return;

  const links = [
    { id: 'home', label: 'Home', href: 'home.html' },
    { id: 'dashboard', label: 'My Portfolios', href: 'dashboard.html' },
    { id: 'builder', label: 'Create / Edit', href: 'builder.html' },
    { id: 'templates', label: 'Templates', href: 'templates.html' },
    { id: 'preview', label: 'Preview', href: 'preview.html' },
  ];

  const isDark = getTheme() === 'dark';

  host.innerHTML = `
    <header class="site-header">
      <div class="container site-header-inner">
        <a href="home.html" class="brand" aria-label="${APP_NAME} Home">
          <span class="brand-mark">F</span>
          <span>${APP_NAME}</span>
        </a>

        <nav class="nav-links" id="site-nav-links" aria-label="Primary navigation">
          ${links
            .map(
              (l) =>
                `<a href="${l.href}" class="nav-link ${activePage === l.id ? 'active' : ''}">${l.label}</a>`
            )
            .join('')}
        </nav>

        <div class="nav-actions">
          <span class="badge badge-success" title="All data remains on your computer — zero cloud servers">
            &#128274; Local Only
          </span>
          <button type="button" class="icon-btn" id="theme-toggle-btn" title="Toggle Light / Dark theme" aria-label="Toggle theme">
            ${isDark ? '&#9728;' : '&#9790;'}
          </button>
          <button type="button" class="icon-btn nav-mobile-toggle" id="nav-mobile-btn" aria-label="Toggle menu">
            &#9776;
          </button>
        </div>
      </div>
    </header>
  `;

  const themeBtn = document.getElementById('theme-toggle-btn');
  themeBtn.addEventListener('click', () => {
    const next = getTheme() === 'dark' ? 'light' : 'dark';
    setTheme(next);
    themeBtn.innerHTML = next === 'dark' ? '&#9728;' : '&#9790;';
  });

  const mobileBtn = document.getElementById('nav-mobile-btn');
  const navLinks = document.getElementById('site-nav-links');
  mobileBtn.addEventListener('click', () => {
    navLinks.classList.toggle('open');
  });
}

export function mountFooter() {
  const host = document.getElementById('footer-root');
  if (!host) return;
  host.innerHTML = `
    <footer class="site-footer">
      <div class="container site-footer-inner">
        <span><strong>${APP_NAME}</strong> &middot; Student Portfolio Generator &middot; 100% On-Device Privacy</span>
        <span>No cloud database &middot; Stored in IndexedDB &amp; your local backup folder</span>
      </div>
    </footer>
  `;
}

export function mountSavePill(elementId) {
  const el = document.getElementById(elementId);
  if (!el) return () => {};
  return onSaveStatus((status) => {
    el.className = `save-pill ${status.state}`;
    el.title = status.detail || status.label;
    el.innerHTML = `<span class="save-dot"></span><span>${escapeHtml(status.label)}</span>`;
  });
}

export async function mountBackupReminder(containerId, { onBackupClick } = {}) {
  const host = document.getElementById(containerId);
  if (!host) return;

  const reminder = await getBackupReminderState();
  if (!reminder.shouldRemind) {
    host.innerHTML = '';
    return;
  }

  host.innerHTML = `
    <div class="reminder-banner" role="status">
      <div class="reminder-banner-body">
        <span style="font-size:1.15rem">&#128190;</span>
        <div>
          <strong>Backup Reminder:</strong> ${escapeHtml(reminder.message)}
        </div>
      </div>
      <div class="reminder-actions">
        <button type="button" class="btn btn-sm btn-primary" id="reminder-backup-btn">Backup Now</button>
        <button type="button" class="btn btn-sm btn-ghost" id="reminder-dismiss-btn">Later</button>
      </div>
    </div>
  `;

  document.getElementById('reminder-backup-btn').addEventListener('click', () => {
    if (typeof onBackupClick === 'function') {
      onBackupClick();
    } else {
      window.location.href = 'dashboard.html#backup-section';
    }
  });

  document.getElementById('reminder-dismiss-btn').addEventListener('click', () => {
    dismissBackupReminder();
    host.innerHTML = '';
  });
}
