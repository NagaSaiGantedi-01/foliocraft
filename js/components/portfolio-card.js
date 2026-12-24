/**
 * Reusable Portfolio Card component for the My Portfolios Dashboard.
 */

import { escapeHtml, getTemplateMeta } from '../services/template-engine.js';
import { getAvatarById } from '../services/media-service.js';

function formatShortDate(iso) {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function getInitials(name) {
  const parts = String(name || 'S').trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0] || '').join('').toUpperCase() || 'S';
}

export function renderPortfolioCard(portfolio, photoUrl = null) {
  const meta = getTemplateMeta(portfolio.templateId);
  const fullName = portfolio.personal?.fullName || 'Unnamed Student';
  const title = portfolio.title || fullName;
  const accent = portfolio.accentColor || meta.defaultAccent;

  let avatarHtml;
  if (portfolio.imageMode === 'photo' && photoUrl) {
    avatarHtml = `<img class="pf-dash-avatar" src="${escapeHtml(photoUrl)}" alt="${escapeHtml(fullName)}" />`;
  } else if (portfolio.imageMode === 'avatar') {
    const avatar = getAvatarById(portfolio.avatarId);
    avatarHtml = `<img class="pf-dash-avatar" src="${escapeHtml(avatar.path)}" alt="${escapeHtml(fullName)}" />`;
  } else {
    avatarHtml = `<div class="pf-dash-avatar">${escapeHtml(getInitials(fullName))}</div>`;
  }

  const isEditedSinceBackup =
    !portfolio.lastExportedAt ||
    new Date(portfolio.updatedAt).getTime() > new Date(portfolio.lastExportedAt).getTime();

  return `
    <article class="card pf-dash-card" data-portfolio-id="${escapeHtml(portfolio.id)}">
      <div class="pf-dash-card-accent" style="background:${escapeHtml(accent)}"></div>
      <div class="pf-dash-card-body">
        <div class="pf-dash-card-top">
          ${avatarHtml}
          <div style="min-width:0;flex:1">
            <h3 class="pf-dash-card-title" title="${escapeHtml(title)}">${escapeHtml(title)}</h3>
            <div class="text-xs text-muted">${escapeHtml(fullName)}${portfolio.personal?.headline ? ` &middot; ${escapeHtml(portfolio.personal.headline.slice(0, 38))}${portfolio.personal.headline.length > 38 ? '…' : ''}` : ''}</div>
          </div>
        </div>

        <div class="pf-dash-card-meta">
          <span class="badge badge-primary">${escapeHtml(meta.name)}</span>
          <span class="badge ${isEditedSinceBackup ? 'badge-warning' : 'badge-success'}">
            ${isEditedSinceBackup ? 'Not backed up' : 'Backed up'}
          </span>
        </div>

        <div class="text-xs text-muted">
          Updated ${escapeHtml(formatShortDate(portfolio.updatedAt))}
          ${portfolio.lastExportedAt ? ` &middot; Exported ${escapeHtml(formatShortDate(portfolio.lastExportedAt))}` : ''}
        </div>
      </div>

      <div class="pf-dash-card-actions">
        <a href="builder.html?id=${encodeURIComponent(portfolio.id)}" class="btn btn-sm btn-primary">Edit</a>
        <a href="preview.html?id=${encodeURIComponent(portfolio.id)}" class="btn btn-sm btn-secondary">Preview</a>
        <button type="button" class="btn btn-sm btn-secondary" data-action="export-zip" data-id="${escapeHtml(portfolio.id)}" title="Backup this portfolio as ZIP (JSON + photo + PDF)">ZIP</button>
        <button type="button" class="btn btn-sm btn-secondary" data-action="export-json" data-id="${escapeHtml(portfolio.id)}" title="Export this portfolio as JSON">JSON</button>
        <button type="button" class="btn btn-sm btn-ghost" data-action="duplicate" data-id="${escapeHtml(portfolio.id)}" title="Duplicate portfolio">Copy</button>
        <button type="button" class="btn btn-sm btn-danger-outline" data-action="delete" data-id="${escapeHtml(portfolio.id)}" title="Delete portfolio">Delete</button>
      </div>
    </article>
  `;
}
