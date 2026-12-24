/**
 * Student Details Builder Controller (builder.html)
 * Features:
 *  - Multi-tab form with Education, Skills, Projects, Experience, Certifications,
 *    Languages, Interests/Hobbies, Photo/Avatar/No Image, and Template & Accent Style
 *  - Split-pane real-time live preview
 *  - Debounced auto-save to IndexedDB with Saving / Saved Locally / Save Failed status
 */

import {
  ACCENT_PRESETS,
  AUTO_SAVE_DEBOUNCE_MS,
  AVATARS,
  PROFICIENCY_LEVELS,
  TEMPLATES,
} from '../config/constants.js';
import { createEmptyPortfolio, createSamplePortfolio, generateId } from '../config/sample-data.js';
import { mountNavbar, mountSavePill } from '../components/navbar.js';
import { initToastListener } from '../components/toast.js';
import { confirmDialog } from '../components/modal.js';
import { setActivePortfolioId } from '../storage/prefs-store.js';
import {
  compressImageFile,
  createObjectUrl,
  revokeObjectUrl,
} from '../services/media-service.js';
import {
  createPortfolio,
  getOrPickActivePortfolio,
  getPortfolio,
  getPortfolioPhotoAsset,
  removePortfolioPhoto,
  savePhotoBlob,
  savePortfolio,
  validatePortfolio,
} from '../services/portfolio-service.js';
import {
  ensureTemplateStylesheet,
  escapeHtml,
  renderPortfolioHTML,
} from '../services/template-engine.js';
import { emitActivity, emitSaveStatus } from '../services/status-service.js';

const TAB_ORDER = ['personal', 'image', 'education', 'skills', 'projects', 'experience', 'certs', 'extras', 'design'];

let portfolio = null;
let activePhotoUrl = null;
let saveTimer = null;
let currentTab = 'personal';

function setPhotoUrl(blob) {
  if (activePhotoUrl) {
    revokeObjectUrl(activePhotoUrl);
    activePhotoUrl = null;
  }
  if (blob) {
    activePhotoUrl = createObjectUrl(blob);
  }
}

function scheduleSave() {
  emitSaveStatus('saving', 'Saving changes locally…');
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      portfolio = await savePortfolio(portfolio, { emitStatus: true });
      setActivePortfolioId(portfolio.id);
    } catch (err) {
      emitSaveStatus('failed', err.message || 'Auto-save failed');
    }
  }, AUTO_SAVE_DEBOUNCE_MS);
}

async function flushSaveNow() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  portfolio = await savePortfolio(portfolio, { emitStatus: true });
  setActivePortfolioId(portfolio.id);
}

function renderLivePreview() {
  ensureTemplateStylesheet(portfolio.templateId);
  const host = document.getElementById('builder-live-preview');
  host.innerHTML = renderPortfolioHTML(portfolio, { photoUrl: activePhotoUrl });
  document.getElementById('live-template-quick').value = portfolio.templateId;
  document.getElementById('open-full-preview-link').href = `preview.html?id=${encodeURIComponent(portfolio.id)}`;
}

function showTab(tabId) {
  currentTab = tabId;
  document.querySelectorAll('.builder-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });
  document.querySelectorAll('.builder-section-card').forEach((panel) => {
    panel.classList.toggle('active', panel.dataset.panel === tabId);
  });
  const idx = TAB_ORDER.indexOf(tabId);
  document.getElementById('prev-tab-btn').disabled = idx <= 0;
  document.getElementById('next-tab-btn').textContent =
    idx >= TAB_ORDER.length - 1 ? 'Generate Portfolio →' : 'Next Section →';
}

function syncPersonalFields() {
  document.getElementById('portfolio-title-input').value = portfolio.title || '';
  const map = ['fullName', 'headline', 'email', 'phone', 'location', 'summary', 'website', 'github', 'linkedin'];
  for (const key of map) {
    const el = document.getElementById(`f-${key}`);
    if (el) el.value = portfolio.personal[key] || '';
  }
}

function syncImageControls() {
  document.querySelectorAll('#image-mode-selector button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === portfolio.imageMode);
  });
  document.getElementById('avatar-panel').hidden = portfolio.imageMode !== 'avatar';
  document.getElementById('photo-panel').hidden = portfolio.imageMode !== 'photo';
  document.getElementById('no-image-panel').hidden = portfolio.imageMode !== 'none';

  document.querySelectorAll('.avatar-option').forEach((btn) => {
    btn.classList.toggle('selected', btn.dataset.avatarId === portfolio.avatarId);
  });

  const photoWrap = document.getElementById('photo-current-wrap');
  const photoImg = document.getElementById('photo-preview-img');
  if (activePhotoUrl) {
    photoWrap.hidden = false;
    photoImg.src = activePhotoUrl;
  } else {
    photoWrap.hidden = true;
    photoImg.removeAttribute('src');
  }
}

function renderEducationList() {
  const host = document.getElementById('education-list');
  if (portfolio.education.length === 0) {
    host.innerHTML = '<p class="text-sm text-muted" style="margin:0">No education entries yet. Click <strong>+ Add Education</strong>.</p>';
    return;
  }
  host.innerHTML = portfolio.education
    .map(
      (edu, i) => `
      <div class="repeat-item" data-edu-index="${i}">
        <div class="repeat-item-head">
          <span>Education #${i + 1}</span>
          <button type="button" class="btn btn-sm btn-ghost" data-remove-edu="${i}">Remove</button>
        </div>
        <div class="form-grid">
          <div class="field span-2">
            <label>Institution / University</label>
            <input class="input" data-edu-field="institution" value="${escapeHtml(edu.institution)}" placeholder="e.g., National Institute of Technology" />
          </div>
          <div class="field">
            <label>Degree</label>
            <input class="input" data-edu-field="degree" value="${escapeHtml(edu.degree)}" placeholder="e.g., B.Tech" />
          </div>
          <div class="field">
            <label>Major / Field</label>
            <input class="input" data-edu-field="field" value="${escapeHtml(edu.field)}" placeholder="e.g., Computer Science" />
          </div>
          <div class="field">
            <label>Start Year</label>
            <input class="input" data-edu-field="startYear" value="${escapeHtml(edu.startYear)}" placeholder="2023" />
          </div>
          <div class="field">
            <label>End Year (or Expected)</label>
            <input class="input" data-edu-field="endYear" value="${escapeHtml(edu.endYear)}" placeholder="2027" />
          </div>
          <div class="field">
            <label>GPA / Percentage</label>
            <input class="input" data-edu-field="gpa" value="${escapeHtml(edu.gpa)}" placeholder="9.1 / 10" />
          </div>
          <div class="field span-2">
            <label>Highlights / Coursework</label>
            <textarea class="textarea" style="min-height:66px" data-edu-field="highlights" placeholder="Key subjects, honors, clubs…">${escapeHtml(edu.highlights)}</textarea>
          </div>
        </div>
      </div>
    `
    )
    .join('');

  host.querySelectorAll('[data-edu-index]').forEach((card) => {
    const idx = Number(card.dataset.eduIndex);
    card.querySelectorAll('[data-edu-field]').forEach((input) => {
      input.addEventListener('input', () => {
        portfolio.education[idx][input.dataset.eduField] = input.value;
        renderLivePreview();
        scheduleSave();
      });
    });
  });

  host.querySelectorAll('[data-remove-edu]').forEach((btn) => {
    btn.addEventListener('click', () => {
      portfolio.education.splice(Number(btn.dataset.removeEdu), 1);
      renderEducationList();
      renderLivePreview();
      scheduleSave();
    });
  });
}

function renderSkillsList() {
  const host = document.getElementById('skills-tag-list');
  if (portfolio.skills.length === 0) {
    host.innerHTML = '<span class="text-xs text-muted">No skills added yet.</span>';
    return;
  }
  host.innerHTML = portfolio.skills
    .map(
      (s, idx) => `
      <span class="editable-tag">
        <span>${escapeHtml(s.name)} <span style="opacity:0.65;font-weight:400">(${escapeHtml(s.category)})</span></span>
        <button type="button" data-remove-skill="${idx}" aria-label="Remove ${escapeHtml(s.name)}">&times;</button>
      </span>
    `
    )
    .join('');

  host.querySelectorAll('[data-remove-skill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      portfolio.skills.splice(Number(btn.dataset.removeSkill), 1);
      renderSkillsList();
      renderLivePreview();
      scheduleSave();
    });
  });
}

function renderProjectsList() {
  const host = document.getElementById('projects-list');
  if (portfolio.projects.length === 0) {
    host.innerHTML = '<p class="text-sm text-muted" style="margin:0">No projects yet. Click <strong>+ Add Project</strong>.</p>';
    return;
  }
  host.innerHTML = portfolio.projects
    .map(
      (pr, i) => `
      <div class="repeat-item" data-pr-index="${i}">
        <div class="repeat-item-head">
          <span>Project #${i + 1}</span>
          <button type="button" class="btn btn-sm btn-ghost" data-remove-pr="${i}">Remove</button>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>Project Title</label>
            <input class="input" data-pr-field="title" value="${escapeHtml(pr.title)}" placeholder="e.g., CampusPulse" />
          </div>
          <div class="field">
            <label>Your Role</label>
            <input class="input" data-pr-field="role" value="${escapeHtml(pr.role)}" placeholder="Lead Developer" />
          </div>
          <div class="field">
            <label>Tech Stack / Tools</label>
            <input class="input" data-pr-field="techStack" value="${escapeHtml(pr.techStack)}" placeholder="HTML, CSS, JavaScript" />
          </div>
          <div class="field">
            <label>Live Demo / GitHub Link</label>
            <input class="input" data-pr-field="link" value="${escapeHtml(pr.link)}" placeholder="https://github.com/..." />
          </div>
          <div class="field span-2">
            <label>Description</label>
            <textarea class="textarea" style="min-height:70px" data-pr-field="description" placeholder="What problem did it solve and what did you build?">${escapeHtml(pr.description)}</textarea>
          </div>
        </div>
      </div>
    `
    )
    .join('');

  host.querySelectorAll('[data-pr-index]').forEach((card) => {
    const idx = Number(card.dataset.prIndex);
    card.querySelectorAll('[data-pr-field]').forEach((input) => {
      input.addEventListener('input', () => {
        portfolio.projects[idx][input.dataset.prField] = input.value;
        renderLivePreview();
        scheduleSave();
      });
    });
  });

  host.querySelectorAll('[data-remove-pr]').forEach((btn) => {
    btn.addEventListener('click', () => {
      portfolio.projects.splice(Number(btn.dataset.removePr), 1);
      renderProjectsList();
      renderLivePreview();
      scheduleSave();
    });
  });
}

function renderExperienceList() {
  const host = document.getElementById('experience-list');
  if (portfolio.experience.length === 0) {
    host.innerHTML = '<p class="text-sm text-muted" style="margin:0">No experience entries yet. Click <strong>+ Add Experience</strong>.</p>';
    return;
  }
  host.innerHTML = portfolio.experience
    .map(
      (x, i) => `
      <div class="repeat-item" data-exp-index="${i}">
        <div class="repeat-item-head">
          <span>Experience #${i + 1}</span>
          <button type="button" class="btn btn-sm btn-ghost" data-remove-exp="${i}">Remove</button>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>Organization / Company</label>
            <input class="input" data-exp-field="organization" value="${escapeHtml(x.organization)}" />
          </div>
          <div class="field">
            <label>Role / Title</label>
            <input class="input" data-exp-field="role" value="${escapeHtml(x.role)}" />
          </div>
          <div class="field">
            <label>Start Date</label>
            <input class="input" data-exp-field="startDate" value="${escapeHtml(x.startDate)}" placeholder="May 2026" />
          </div>
          <div class="field">
            <label>End Date</label>
            <input class="input" data-exp-field="endDate" value="${escapeHtml(x.endDate)}" placeholder="Jul 2026 or Present" />
          </div>
          <div class="field span-2">
            <label>Key Contributions</label>
            <textarea class="textarea" style="min-height:70px" data-exp-field="description">${escapeHtml(x.description)}</textarea>
          </div>
        </div>
      </div>
    `
    )
    .join('');

  host.querySelectorAll('[data-exp-index]').forEach((card) => {
    const idx = Number(card.dataset.expIndex);
    card.querySelectorAll('[data-exp-field]').forEach((input) => {
      input.addEventListener('input', () => {
        portfolio.experience[idx][input.dataset.expField] = input.value;
        renderLivePreview();
        scheduleSave();
      });
    });
  });

  host.querySelectorAll('[data-remove-exp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      portfolio.experience.splice(Number(btn.dataset.removeExp), 1);
      renderExperienceList();
      renderLivePreview();
      scheduleSave();
    });
  });
}

function renderCertsList() {
  const host = document.getElementById('certs-list');
  if (portfolio.certifications.length === 0) {
    host.innerHTML = '<p class="text-sm text-muted" style="margin:0">No certifications added yet.</p>';
    return;
  }
  host.innerHTML = portfolio.certifications
    .map(
      (c, i) => `
      <div class="repeat-item" data-cert-index="${i}">
        <div class="repeat-item-head">
          <span>Certification #${i + 1}</span>
          <button type="button" class="btn btn-sm btn-ghost" data-remove-cert="${i}">Remove</button>
        </div>
        <div class="form-grid">
          <div class="field span-2">
            <label>Title</label>
            <input class="input" data-cert-field="title" value="${escapeHtml(c.title)}" />
          </div>
          <div class="field">
            <label>Issuer</label>
            <input class="input" data-cert-field="issuer" value="${escapeHtml(c.issuer)}" />
          </div>
          <div class="field">
            <label>Year</label>
            <input class="input" data-cert-field="year" value="${escapeHtml(c.year)}" placeholder="2026" />
          </div>
          <div class="field span-2">
            <label>Credential ID (optional)</label>
            <input class="input" data-cert-field="credentialId" value="${escapeHtml(c.credentialId)}" />
          </div>
        </div>
      </div>
    `
    )
    .join('');

  host.querySelectorAll('[data-cert-index]').forEach((card) => {
    const idx = Number(card.dataset.certIndex);
    card.querySelectorAll('[data-cert-field]').forEach((input) => {
      input.addEventListener('input', () => {
        portfolio.certifications[idx][input.dataset.certField] = input.value;
        renderLivePreview();
        scheduleSave();
      });
    });
  });

  host.querySelectorAll('[data-remove-cert]').forEach((btn) => {
    btn.addEventListener('click', () => {
      portfolio.certifications.splice(Number(btn.dataset.removeCert), 1);
      renderCertsList();
      renderLivePreview();
      scheduleSave();
    });
  });
}

function renderLanguagesList() {
  const host = document.getElementById('languages-list');
  if (portfolio.languages.length === 0) {
    host.innerHTML = '<span class="text-xs text-muted">No languages added yet.</span>';
    return;
  }
  host.innerHTML = portfolio.languages
    .map(
      (l, idx) => `
      <span class="editable-tag">
        <span>${escapeHtml(l.name)} <span style="opacity:0.65;font-weight:400">(${escapeHtml(l.proficiency)})</span></span>
        <button type="button" data-remove-lang="${idx}" aria-label="Remove ${escapeHtml(l.name)}">&times;</button>
      </span>
    `
    )
    .join('');

  host.querySelectorAll('[data-remove-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      portfolio.languages.splice(Number(btn.dataset.removeLang), 1);
      renderLanguagesList();
      renderLivePreview();
      scheduleSave();
    });
  });
}

function renderInterestsList() {
  const host = document.getElementById('interests-list');
  if (portfolio.interests.length === 0) {
    host.innerHTML = '<span class="text-xs text-muted">No interests added yet.</span>';
    return;
  }
  host.innerHTML = portfolio.interests
    .map(
      (interest, idx) => `
      <span class="editable-tag">
        <span>${escapeHtml(interest)}</span>
        <button type="button" data-remove-interest="${idx}" aria-label="Remove ${escapeHtml(interest)}">&times;</button>
      </span>
    `
    )
    .join('');

  host.querySelectorAll('[data-remove-interest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      portfolio.interests.splice(Number(btn.dataset.removeInterest), 1);
      renderInterestsList();
      renderLivePreview();
      scheduleSave();
    });
  });
}

function syncDesignControls() {
  document.getElementById('design-template-select').value = portfolio.templateId;
  document.querySelectorAll('#design-accent-row .accent-swatch').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.color.toLowerCase() === String(portfolio.accentColor).toLowerCase());
  });
}

function syncAllUI() {
  syncPersonalFields();
  syncImageControls();
  renderEducationList();
  renderSkillsList();
  renderProjectsList();
  renderExperienceList();
  renderCertsList();
  renderLanguagesList();
  renderInterestsList();
  syncDesignControls();
  renderLivePreview();
}

async function init() {
  mountNavbar('builder');
  initToastListener();
  mountSavePill('builder-save-pill');

  // Populate static selectors
  const avatarGrid = document.getElementById('avatar-grid');
  avatarGrid.innerHTML = AVATARS.map(
    (av) => `
      <button type="button" class="avatar-option" data-avatar-id="${escapeHtml(av.id)}">
        <img src="${escapeHtml(av.path)}" alt="${escapeHtml(av.label)}" />
        <span>${escapeHtml(av.label)}</span>
      </button>
    `
  ).join('');

  const langLevelSelect = document.getElementById('lang-level-select');
  langLevelSelect.innerHTML = PROFICIENCY_LEVELS.map((l) => `<option value="${escapeHtml(l)}">${escapeHtml(l)}</option>`).join('');

  const tmplSelect = document.getElementById('design-template-select');
  const quickSelect = document.getElementById('live-template-quick');
  for (const t of TEMPLATES) {
    const html = `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)} — ${escapeHtml(t.tagline)}</option>`;
    tmplSelect.insertAdjacentHTML('beforeend', html);
    quickSelect.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`);
  }

  const accentRow = document.getElementById('design-accent-row');
  accentRow.innerHTML = ACCENT_PRESETS.map(
    (a) => `<button type="button" class="accent-swatch" data-color="${escapeHtml(a.value)}" style="background:${escapeHtml(a.value)}" title="${escapeHtml(a.name)}" aria-label="${escapeHtml(a.name)}"></button>`
  ).join('');

  // Load requested portfolio or active draft or create a fresh one
  const params = new URLSearchParams(window.location.search);
  const requestedId = params.get('id');
  const requestedTemplate = params.get('template');

  if (requestedId) {
    portfolio = await getPortfolio(requestedId);
  }
  if (!portfolio) {
    portfolio = await getOrPickActivePortfolio();
  }
  if (!portfolio) {
    const starterMeta = requestedTemplate && TEMPLATES.find((t) => t.id === requestedTemplate);
    portfolio = createEmptyPortfolio({
      templateId: starterMeta ? starterMeta.id : undefined,
      accentColor: starterMeta ? starterMeta.defaultAccent : undefined,
    });
  } else {
    if (requestedTemplate && TEMPLATES.some((t) => t.id === requestedTemplate)) {
      portfolio.templateId = requestedTemplate;
      await savePortfolio(portfolio, { emitStatus: true });
    }
    setActivePortfolioId(portfolio.id);
  }

  // Load photo blob if any
  const existingAsset = await getPortfolioPhotoAsset(portfolio);
  if (existingAsset && existingAsset.blob) {
    setPhotoUrl(existingAsset.blob);
    document.getElementById('photo-file-label').textContent = existingAsset.filename || 'Photo saved locally';
  }

  syncAllUI();

  // Tabs & Navigation
  document.querySelectorAll('.builder-tab').forEach((btn) => {
    btn.addEventListener('click', () => showTab(btn.dataset.tab));
  });

  document.getElementById('prev-tab-btn').addEventListener('click', () => {
    const idx = TAB_ORDER.indexOf(currentTab);
    if (idx > 0) showTab(TAB_ORDER[idx - 1]);
  });

  document.getElementById('next-tab-btn').addEventListener('click', async () => {
    const idx = TAB_ORDER.indexOf(currentTab);
    if (idx < TAB_ORDER.length - 1) {
      showTab(TAB_ORDER[idx + 1]);
    } else {
      await handleGenerate();
    }
  });

  // Mobile split toggle
  document.getElementById('toggle-pane-btn').addEventListener('click', (e) => {
    const shell = document.getElementById('builder-shell');
    const showing = shell.classList.toggle('show-preview');
    e.target.textContent = showing ? 'Edit Form' : 'Live Preview';
  });

  // Portfolio title & Personal fields
  document.getElementById('portfolio-title-input').addEventListener('input', (e) => {
    portfolio.title = e.target.value;
    scheduleSave();
  });

  const personalFields = ['fullName', 'headline', 'email', 'phone', 'location', 'summary', 'website', 'github', 'linkedin'];
  for (const key of personalFields) {
    document.getElementById(`f-${key}`).addEventListener('input', (e) => {
      portfolio.personal[key] = e.target.value;
      renderLivePreview();
      scheduleSave();
    });
  }

  // Image Mode Selector
  document.querySelectorAll('#image-mode-selector button').forEach((btn) => {
    btn.addEventListener('click', () => {
      portfolio.imageMode = btn.dataset.mode;
      syncImageControls();
      renderLivePreview();
      scheduleSave();
    });
  });

  document.querySelectorAll('.avatar-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      portfolio.avatarId = btn.dataset.avatarId;
      portfolio.imageMode = 'avatar';
      syncImageControls();
      renderLivePreview();
      scheduleSave();
    });
  });

  // Photo Upload -> Canvas resize -> IndexedDB Blob
  document.getElementById('photo-file-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      emitSaveStatus('saving', 'Processing & saving photo locally…');
      const compressed = await compressImageFile(file);
      const asset = await savePhotoBlob(portfolio.id, compressed.blob, {
        mimeType: compressed.mimeType,
        filename: compressed.filename,
      });
      portfolio.photoAssetId = asset.id;
      portfolio.imageMode = 'photo';
      setPhotoUrl(compressed.blob);
      document.getElementById('photo-file-label').textContent = `${compressed.filename} (${compressed.width}×${compressed.height})`;
      syncImageControls();
      renderLivePreview();
      await flushSaveNow();
      emitActivity({ level: 'success', title: 'Photo Saved Locally', message: 'Resized and stored in IndexedDB on this device.' });
    } catch (err) {
      emitSaveStatus('failed', err.message);
      emitActivity({ level: 'error', title: 'Photo Upload Failed', message: err.message });
    } finally {
      e.target.value = '';
    }
  });

  document.getElementById('photo-remove-btn').addEventListener('click', async () => {
    await removePortfolioPhoto(portfolio.id);
    portfolio.photoAssetId = null;
    portfolio.imageMode = 'avatar';
    setPhotoUrl(null);
    syncImageControls();
    renderLivePreview();
    await flushSaveNow();
  });

  // Add buttons for repeating sections
  document.getElementById('add-education-btn').addEventListener('click', () => {
    portfolio.education.push({ id: generateId('edu'), institution: '', degree: '', field: '', startYear: '', endYear: '', gpa: '', highlights: '' });
    renderEducationList();
    scheduleSave();
  });

  document.getElementById('add-project-btn').addEventListener('click', () => {
    portfolio.projects.push({ id: generateId('pr'), title: '', role: '', techStack: '', link: '', description: '' });
    renderProjectsList();
    scheduleSave();
  });

  document.getElementById('add-experience-btn').addEventListener('click', () => {
    portfolio.experience.push({ id: generateId('exp'), organization: '', role: '', startDate: '', endDate: '', description: '' });
    renderExperienceList();
    scheduleSave();
  });

  document.getElementById('add-cert-btn').addEventListener('click', () => {
    portfolio.certifications.push({ id: generateId('cert'), title: '', issuer: '', year: '', credentialId: '' });
    renderCertsList();
    scheduleSave();
  });

  // Skills quick-add
  function addSkill() {
    const input = document.getElementById('skill-name-input');
    const name = input.value.trim();
    if (!name) return;
    const category = document.getElementById('skill-cat-select').value;
    portfolio.skills.push({ id: generateId('sk'), name, category });
    input.value = '';
    renderSkillsList();
    renderLivePreview();
    scheduleSave();
  }
  document.getElementById('add-skill-btn').addEventListener('click', addSkill);
  document.getElementById('skill-name-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addSkill();
    }
  });

  // Languages quick-add
  function addLanguage() {
    const input = document.getElementById('lang-name-input');
    const name = input.value.trim();
    if (!name) return;
    const proficiency = langLevelSelect.value;
    portfolio.languages.push({ id: generateId('lang'), name, proficiency });
    input.value = '';
    renderLanguagesList();
    renderLivePreview();
    scheduleSave();
  }
  document.getElementById('add-lang-btn').addEventListener('click', addLanguage);
  document.getElementById('lang-name-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addLanguage();
    }
  });

  // Interests quick-add
  function addInterest() {
    const input = document.getElementById('interest-input');
    const val = input.value.trim();
    if (!val) return;
    portfolio.interests.push(val);
    input.value = '';
    renderInterestsList();
    renderLivePreview();
    scheduleSave();
  }
  document.getElementById('add-interest-btn').addEventListener('click', addInterest);
  document.getElementById('interest-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addInterest();
    }
  });

  // Template & accent pickers
  function switchTemplate(templateId) {
    portfolio.templateId = templateId;
    const meta = TEMPLATES.find((t) => t.id === templateId);
    if (meta) portfolio.accentColor = meta.defaultAccent;
    syncDesignControls();
    renderLivePreview();
    scheduleSave();
  }
  tmplSelect.addEventListener('change', (e) => switchTemplate(e.target.value));
  quickSelect.addEventListener('change', (e) => switchTemplate(e.target.value));

  document.querySelectorAll('#design-accent-row .accent-swatch').forEach((btn) => {
    btn.addEventListener('click', () => {
      portfolio.accentColor = btn.dataset.color;
      syncDesignControls();
      renderLivePreview();
      scheduleSave();
    });
  });

  // Sample & Clear buttons
  document.getElementById('builder-sample-btn').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Load Sample Student Data?',
      message: 'This fills the current portfolio with example student details so you can test templates right away.',
      confirmText: 'Load Sample',
    });
    if (!ok) return;
    const sample = createSamplePortfolio({
      id: portfolio.id,
      createdAt: portfolio.createdAt,
      templateId: portfolio.templateId,
      accentColor: portfolio.accentColor,
      photoAssetId: portfolio.photoAssetId,
    });
    portfolio = sample;
    syncAllUI();
    await flushSaveNow();
    emitActivity({ level: 'success', title: 'Sample Loaded', message: 'You can edit any field or preview all 6 templates.' });
  });

  document.getElementById('builder-clear-btn').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Clear Current Form?',
      message: 'This resets all text fields and entries in this portfolio. Your uploaded photo can be removed from the Photo / Avatar tab.',
      confirmText: 'Clear Fields',
      danger: true,
    });
    if (!ok) return;
    portfolio = createEmptyPortfolio({
      id: portfolio.id,
      createdAt: portfolio.createdAt,
      templateId: portfolio.templateId,
      accentColor: portfolio.accentColor,
    });
    await removePortfolioPhoto(portfolio.id);
    setPhotoUrl(null);
    syncAllUI();
    await flushSaveNow();
    emitActivity({ level: 'info', title: 'Form Cleared', message: 'All fields reset cleanly.' });
  });

  // Generate & Validate
  async function handleGenerate() {
    const check = validatePortfolio(portfolio);
    const valBox = document.getElementById('builder-validation-box');
    if (!check.valid) {
      valBox.innerHTML = `
        <div class="restore-summary-box" style="border-color:var(--danger);background:var(--danger-soft);margin:0">
          <strong style="color:var(--danger)">Please complete required fields:</strong>
          <ul style="margin:6px 0 0 18px;padding:0;font-size:0.84rem">
            ${check.errors.map((e) => `<li>${escapeHtml(e.message)}</li>`).join('')}
          </ul>
        </div>
      `;
      showTab('personal');
      return;
    }
    valBox.innerHTML = '';
    await flushSaveNow();
    window.location.href = `preview.html?id=${encodeURIComponent(portfolio.id)}`;
  }

  document.getElementById('builder-generate-btn').addEventListener('click', handleGenerate);
  window.addEventListener('beforeunload', () => {
    if (activePhotoUrl) revokeObjectUrl(activePhotoUrl);
  });
}

init();
