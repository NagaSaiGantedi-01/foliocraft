/**
 * Template Gallery Controller (templates.html)
 * Showcases all 6 distinct portfolio templates.
 */

import { TEMPLATES } from '../config/constants.js';
import { mountFooter, mountNavbar } from '../components/navbar.js';
import { initToastListener } from '../components/toast.js';
import { setDefaultTemplate } from '../storage/prefs-store.js';
import {
  createPortfolio,
  getOrPickActivePortfolio,
  updatePortfolio,
} from '../services/portfolio-service.js';
import { escapeHtml } from '../services/template-engine.js';
import { emitActivity } from '../services/status-service.js';

function renderThumb(template) {
  const c = template.defaultAccent;
  if (template.id === 'modern') {
    return `
      <div class="thumb-sheet thumb-modern">
        <div class="thumb-sidebar" style="background:${c}">
          <div style="width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,0.35)"></div>
          <div class="tl w-80" style="background:rgba(255,255,255,0.5)"></div>
          <div class="tl w-60" style="background:rgba(255,255,255,0.35)"></div>
          <div class="tl w-80" style="background:rgba(255,255,255,0.28);margin-top:8px"></div>
          <div class="tl w-60" style="background:rgba(255,255,255,0.28)"></div>
        </div>
        <div class="thumb-lines">
          <div class="tl w-40" style="background:${c}"></div>
          <div class="tl w-100"></div>
          <div class="tl w-80"></div>
          <div class="tl w-40" style="background:${c};margin-top:6px"></div>
          <div class="tl w-100"></div>
          <div class="tl w-80"></div>
        </div>
      </div>
    `;
  }

  if (template.id === 'executive' || template.id === 'tech') {
    return `
      <div class="thumb-sheet">
        <div class="thumb-banner" style="background:#0f172a;border-bottom:3px solid ${c}">
          <div style="width:28px;height:28px;border-radius:6px;background:${c}"></div>
          <div style="flex:1;display:flex;flex-direction:column;gap:4px">
            <div class="tl w-60" style="background:#fff"></div>
            <div class="tl w-40" style="background:#94a3b8"></div>
          </div>
        </div>
        <div class="thumb-lines">
          <div class="tl w-40" style="background:${c}"></div>
          <div class="tl w-100"></div>
          <div class="tl w-80"></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px">
            <div style="height:40px;border:1px solid #cbd5e1;border-radius:4px"></div>
            <div style="height:40px;border:1px solid #cbd5e1;border-radius:4px"></div>
          </div>
        </div>
      </div>
    `;
  }

  if (template.id === 'creative') {
    return `
      <div class="thumb-sheet" style="background:#f8fafc">
        <div class="thumb-banner" style="background:linear-gradient(135deg, ${c}, #0f172a)">
          <div style="width:30px;height:30px;border-radius:9px;background:rgba(255,255,255,0.4)"></div>
          <div style="flex:1;display:flex;flex-direction:column;gap:4px">
            <div class="tl w-60" style="background:#fff"></div>
            <div class="tl w-40" style="background:rgba(255,255,255,0.6)"></div>
          </div>
        </div>
        <div class="thumb-lines">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
            <div style="height:46px;background:#fff;border-top:3px solid ${c};border-radius:5px"></div>
            <div style="height:46px;background:#fff;border-top:3px solid ${c};border-radius:5px"></div>
          </div>
          <div style="height:36px;background:#fff;border-radius:5px;margin-top:4px"></div>
        </div>
      </div>
    `;
  }

  if (template.id === 'academic') {
    return `
      <div class="thumb-sheet" style="background:#fffefb">
        <div class="thumb-banner" style="border-bottom:3px double ${c};justify-content:space-between">
          <div style="flex:1;display:flex;flex-direction:column;gap:4px">
            <div class="tl w-60" style="background:#1c1917"></div>
            <div class="tl w-40" style="background:${c}"></div>
          </div>
          <div style="width:28px;height:28px;border-radius:50%;border:2px solid ${c}"></div>
        </div>
        <div class="thumb-lines">
          <div class="tl w-40" style="background:${c}"></div>
          <div class="tl w-100"></div>
          <div class="tl w-80"></div>
          <div class="tl w-40" style="background:${c};margin-top:6px"></div>
          <div class="tl w-100"></div>
          <div class="tl w-60"></div>
        </div>
      </div>
    `;
  }

  // minimal
  return `
    <div class="thumb-sheet">
      <div class="thumb-banner" style="border-bottom:2px solid ${c}">
        <div style="width:28px;height:28px;border-radius:50%;border:2px solid ${c}"></div>
        <div style="flex:1;display:flex;flex-direction:column;gap:4px">
          <div class="tl w-60" style="background:#0f172a"></div>
          <div class="tl w-40" style="background:${c}"></div>
        </div>
      </div>
      <div class="thumb-lines">
        <div class="tl w-40" style="background:${c}"></div>
        <div class="tl w-100"></div>
        <div class="tl w-100"></div>
        <div class="tl w-80"></div>
        <div class="tl w-40" style="background:${c};margin-top:6px"></div>
        <div class="tl w-100"></div>
      </div>
    </div>
  `;
}

async function init() {
  mountNavbar('templates');
  mountFooter();
  initToastListener();

  const active = await getOrPickActivePortfolio();
  const root = document.getElementById('templates-grid-root');

  root.innerHTML = TEMPLATES.map((t) => {
    const isCurrent = active && active.templateId === t.id;
    return `
      <article class="card template-card ${isCurrent ? 'selected' : ''}">
        <div class="template-thumb">${renderThumb(t)}</div>
        <div class="template-card-body">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <h2 style="font-size:1.1rem">${escapeHtml(t.name)}</h2>
            ${isCurrent ? '<span class="badge badge-success">Active</span>' : ''}
          </div>
          <div class="text-xs text-muted" style="font-weight:600">${escapeHtml(t.tagline)}</div>
          <p class="text-sm text-secondary" style="margin:0;flex:1">${escapeHtml(t.description)}</p>
          <div style="display:flex;flex-wrap:wrap;gap:5px;margin:4px 0 8px">
            ${t.tags.map((tag) => `<span class="badge badge-neutral">${escapeHtml(tag)}</span>`).join('')}
          </div>
          <div style="display:flex;gap:8px">
            ${
              active
                ? `<button type="button" class="btn btn-sm btn-primary" data-apply-tmpl="${escapeHtml(t.id)}" style="flex:1">Apply to Current</button>`
                : ''
            }
            <button type="button" class="btn btn-sm ${active ? 'btn-secondary' : 'btn-primary'}" data-new-tmpl="${escapeHtml(t.id)}" style="${active ? '' : 'flex:1'}">
              ${active ? 'New With This' : 'Use Template'}
            </button>
          </div>
        </div>
      </article>
    `;
  }).join('');

  root.querySelectorAll('[data-apply-tmpl]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const tmplId = btn.dataset.applyTmpl;
      const tmplMeta = TEMPLATES.find((t) => t.id === tmplId);
      setDefaultTemplate(tmplId);
      const updated = await updatePortfolio(active.id, {
        templateId: tmplId,
        accentColor: tmplMeta.defaultAccent,
      });
      emitActivity({ level: 'success', title: 'Template Applied', message: `Switched "${updated.title}" to ${tmplMeta.name}.` });
      window.location.href = `preview.html?id=${encodeURIComponent(updated.id)}`;
    });
  });

  root.querySelectorAll('[data-new-tmpl]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const tmplId = btn.dataset.newTmpl;
      const tmplMeta = TEMPLATES.find((t) => t.id === tmplId);
      setDefaultTemplate(tmplId);
      const created = await createPortfolio({
        title: `New ${tmplMeta.name} Portfolio`,
        templateId: tmplId,
        accentColor: tmplMeta.defaultAccent,
      });
      window.location.href = `builder.html?id=${encodeURIComponent(created.id)}`;
    });
  });
}

init();
