/**
 * Reusable accessible Toast notification component wired to status-service.
 */

import { onActivity } from '../services/status-service.js';
import { escapeHtml } from '../services/template-engine.js';

let containerEl = null;

function ensureContainer() {
  if (containerEl && document.body.contains(containerEl)) return containerEl;
  containerEl = document.createElement('div');
  containerEl.className = 'toast-container';
  containerEl.setAttribute('aria-live', 'polite');
  document.body.appendChild(containerEl);
  return containerEl;
}

export function showToast({ level = 'info', title = '', message = '', durationMs = 4500 }) {
  const root = ensureContainer();
  const toast = document.createElement('div');
  toast.className = `toast ${level}`;
  toast.innerHTML = `
    <div>
      ${title ? `<div class="toast-title">${escapeHtml(title)}</div>` : ''}
      <div class="toast-msg">${escapeHtml(message)}</div>
    </div>
    <button type="button" class="toast-close" aria-label="Dismiss">&times;</button>
  `;

  const remove = () => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    toast.style.transition = 'opacity 0.18s ease, transform 0.18s ease';
    setTimeout(() => toast.remove(), 200);
  };

  toast.querySelector('.toast-close').addEventListener('click', remove);
  root.appendChild(toast);

  if (durationMs > 0) {
    setTimeout(remove, durationMs);
  }
}

export function initToastListener() {
  return onActivity(showToast);
}
