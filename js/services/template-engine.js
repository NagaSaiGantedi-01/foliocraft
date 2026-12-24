/**
 * Template Engine — Pure student portfolio JSON -> HTML renderer.
 * Supports all 6 distinct templates:
 *  - minimal   (Minimal Classic)
 *  - modern    (Modern Sidebar)
 *  - creative  (Creative Bold)
 *  - executive (Executive Slate)
 *  - academic  (Academic Serif)
 *  - tech      (Tech Grid)
 *
 * All user strings are HTML-escaped to prevent XSS.
 */

import { ACCENT_PRESETS, TEMPLATES } from '../config/constants.js';
import { getAvatarById } from './media-service.js';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) return `https://${trimmed}`;
  return '';
}

function displayUrl(raw) {
  return String(raw || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/\/$/, '');
}

function hexToRgb(hex) {
  const clean = String(hex || '#4f46e5').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 79, g: 70, b: 229 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function accentVars(accentColor) {
  const preset = ACCENT_PRESETS.find((p) => p.value.toLowerCase() === String(accentColor || '').toLowerCase());
  const main = accentColor || '#4f46e5';
  const { r, g, b } = hexToRgb(main);
  const soft = preset ? preset.soft : `rgba(${r}, ${g}, ${b}, 0.10)`;
  const dark = preset ? preset.dark : `rgb(${Math.max(0, r - 28)}, ${Math.max(0, g - 28)}, ${Math.max(0, b - 28)})`;
  return `--pf-accent: ${escapeHtml(main)}; --pf-accent-soft: ${escapeHtml(soft)}; --pf-accent-dark: ${escapeHtml(dark)}; --pf-accent-rgb: ${r}, ${g}, ${b};`;
}

export function getTemplateMeta(templateId) {
  return TEMPLATES.find((t) => t.id === templateId) || TEMPLATES[1];
}

export function resolvePortfolioImage(portfolio, photoUrl = null, imageSrcOverride = null) {
  if (!portfolio || portfolio.imageMode === 'none') {
    return { mode: 'none', src: null, alt: '' };
  }
  if (imageSrcOverride) {
    return {
      mode: portfolio.imageMode,
      src: imageSrcOverride,
      alt: `${portfolio.personal?.fullName || 'Student'} profile image`,
    };
  }
  if (portfolio.imageMode === 'photo' && photoUrl) {
    return {
      mode: 'photo',
      src: photoUrl,
      alt: `${portfolio.personal?.fullName || 'Student'} profile photo`,
    };
  }
  const avatar = getAvatarById(portfolio.avatarId);
  return {
    mode: 'avatar',
    src: avatar.path,
    alt: `${portfolio.personal?.fullName || 'Student'} avatar`,
  };
}

function renderAvatarBlock(image, fullName) {
  if (image.mode === 'none' || !image.src) return '';
  return `
    <div class="pf-avatar-wrap">
      <img class="pf-avatar" src="${escapeHtml(image.src)}" alt="${escapeHtml(image.alt || fullName)}" />
    </div>
  `;
}

function renderContactItems(personal) {
  const items = [];
  if (personal.email) {
    items.push(`<span class="pf-contact-item"><span class="pf-icon">&#9993;</span><a href="mailto:${escapeHtml(personal.email)}">${escapeHtml(personal.email)}</a></span>`);
  }
  if (personal.phone) {
    items.push(`<span class="pf-contact-item"><span class="pf-icon">&#9742;</span><span>${escapeHtml(personal.phone)}</span></span>`);
  }
  if (personal.location) {
    items.push(`<span class="pf-contact-item"><span class="pf-icon">&#9679;</span><span>${escapeHtml(personal.location)}</span></span>`);
  }
  const web = safeUrl(personal.website);
  if (web) {
    items.push(`<span class="pf-contact-item"><span class="pf-icon">&#127760;</span><a href="${escapeHtml(web)}" target="_blank" rel="noopener noreferrer">${escapeHtml(displayUrl(personal.website))}</a></span>`);
  }
  const gh = safeUrl(personal.github);
  if (gh) {
    items.push(`<span class="pf-contact-item"><span class="pf-icon">&#10022;</span><a href="${escapeHtml(gh)}" target="_blank" rel="noopener noreferrer">${escapeHtml(displayUrl(personal.github))}</a></span>`);
  }
  const li = safeUrl(personal.linkedin);
  if (li) {
    items.push(`<span class="pf-contact-item"><span class="pf-icon">in</span><a href="${escapeHtml(li)}" target="_blank" rel="noopener noreferrer">${escapeHtml(displayUrl(personal.linkedin))}</a></span>`);
  }
  return items.length ? `<div class="pf-contact-list">${items.join('')}</div>` : '';
}

function renderEducation(education = []) {
  const valid = education.filter((e) => e.institution || e.degree);
  if (!valid.length) return '';
  return `
    <section id="education" class="pf-section pf-education">
      <h2 class="pf-section-title">Education</h2>
      <div class="pf-stack">
        ${valid
          .map(
            (e) => `
          <article class="pf-item">
            <div class="pf-item-head">
              <div>
                <h3 class="pf-item-title">${escapeHtml(e.degree || e.institution)}</h3>
                <p class="pf-item-sub">${escapeHtml(e.degree ? e.institution : e.field)}${e.field && e.degree ? ` &middot; ${escapeHtml(e.field)}` : ''}</p>
              </div>
              <div class="pf-item-meta">
                ${e.startYear || e.endYear ? `<span class="pf-date">${escapeHtml([e.startYear, e.endYear].filter(Boolean).join(' – '))}</span>` : ''}
                ${e.gpa ? `<span class="pf-badge-subtle">${escapeHtml(e.gpa)}</span>` : ''}
              </div>
            </div>
            ${e.highlights ? `<p class="pf-item-body">${escapeHtml(e.highlights)}</p>` : ''}
          </article>
        `
          )
          .join('')}
      </div>
    </section>
  `;
}

function renderExperience(experience = []) {
  const valid = experience.filter((x) => x.organization || x.role);
  if (!valid.length) return '';
  return `
    <section id="experience" class="pf-section pf-experience">
      <h2 class="pf-section-title">Experience &amp; Internships</h2>
      <div class="pf-stack">
        ${valid
          .map(
            (x) => `
          <article class="pf-item">
            <div class="pf-item-head">
              <div>
                <h3 class="pf-item-title">${escapeHtml(x.role || x.organization)}</h3>
                <p class="pf-item-sub">${escapeHtml(x.role ? x.organization : '')}</p>
              </div>
              ${x.startDate || x.endDate ? `<span class="pf-date">${escapeHtml([x.startDate, x.endDate].filter(Boolean).join(' – '))}</span>` : ''}
            </div>
            ${x.description ? `<p class="pf-item-body">${escapeHtml(x.description)}</p>` : ''}
          </article>
        `
          )
          .join('')}
      </div>
    </section>
  `;
}

function renderProjects(projects = []) {
  const valid = projects.filter((p) => p.title || p.description);
  if (!valid.length) return '';
  return `
    <section id="projects" class="pf-section pf-projects">
      <h2 class="pf-section-title">Projects</h2>
      <div class="pf-projects-grid">
        ${valid
          .map((p) => {
            const url = safeUrl(p.link);
            return `
            <article class="pf-card">
              <div class="pf-card-head">
                <h3 class="pf-item-title">${escapeHtml(p.title || 'Untitled Project')}</h3>
                ${url ? `<a class="pf-link-chip" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">View &nearr;</a>` : ''}
              </div>
              ${p.role || p.techStack ? `<p class="pf-tech">${escapeHtml([p.role, p.techStack].filter(Boolean).join(' • '))}</p>` : ''}
              ${p.description ? `<p class="pf-item-body">${escapeHtml(p.description)}</p>` : ''}
            </article>
          `;
          })
          .join('')}
      </div>
    </section>
  `;
}

function renderSkills(skills = [], grouped = true) {
  const valid = skills.filter((s) => s.name && s.name.trim());
  if (!valid.length) return '';
  if (!grouped) {
    return `
      <section id="skills" class="pf-section pf-skills">
        <h2 class="pf-section-title">Skills</h2>
        <div class="pf-chips">
          ${valid.map((s) => `<span class="pf-chip">${escapeHtml(s.name)}</span>`).join('')}
        </div>
      </section>
    `;
  }
  const byCat = new Map();
  for (const s of valid) {
    const cat = s.category || 'Technical';
    if (!byCat.has(cat)) byCat.set(cat, []);
    byCat.get(cat).push(s.name);
  }
  return `
    <section id="skills" class="pf-section pf-skills">
      <h2 class="pf-section-title">Skills</h2>
      <div class="pf-skill-groups">
        ${Array.from(byCat.entries())
          .map(
            ([cat, items]) => `
          <div class="pf-skill-group">
            <span class="pf-skill-cat">${escapeHtml(cat)}</span>
            <div class="pf-chips">
              ${items.map((name) => `<span class="pf-chip">${escapeHtml(name)}</span>`).join('')}
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    </section>
  `;
}

function renderCertifications(certifications = []) {
  const valid = certifications.filter((c) => c.title);
  if (!valid.length) return '';
  return `
    <section id="certifications" class="pf-section pf-certs">
      <h2 class="pf-section-title">Certifications</h2>
      <div class="pf-stack">
        ${valid
          .map(
            (c) => `
          <article class="pf-cert-item">
            <div>
              <h3 class="pf-item-title">${escapeHtml(c.title)}</h3>
              <p class="pf-item-sub">${[c.issuer ? escapeHtml(c.issuer) : '', c.credentialId ? `ID: ${escapeHtml(c.credentialId)}` : ''].filter(Boolean).join(' &middot; ')}</p>
            </div>
            ${c.year ? `<span class="pf-date">${escapeHtml(c.year)}</span>` : ''}
          </article>
        `
          )
          .join('')}
      </div>
    </section>
  `;
}

function renderLanguages(languages = []) {
  const valid = languages.filter((l) => l.name && l.name.trim());
  if (!valid.length) return '';
  return `
    <section id="languages" class="pf-section pf-languages">
      <h2 class="pf-section-title">Languages</h2>
      <div class="pf-lang-list">
        ${valid
          .map(
            (l) => `
          <div class="pf-lang-item">
            <span class="pf-lang-name">${escapeHtml(l.name)}</span>
            ${l.proficiency ? `<span class="pf-lang-level">${escapeHtml(l.proficiency)}</span>` : ''}
          </div>
        `
          )
          .join('')}
      </div>
    </section>
  `;
}

function renderInterests(interests = []) {
  const valid = interests.filter((i) => String(i || '').trim());
  if (!valid.length) return '';
  return `
    <section id="interests" class="pf-section pf-interests">
      <h2 class="pf-section-title">Interests &amp; Hobbies</h2>
      <div class="pf-chips pf-chips-soft">
        ${valid.map((i) => `<span class="pf-chip pf-chip-soft">${escapeHtml(i)}</span>`).join('')}
      </div>
    </section>
  `;
}

function renderAbout(summary) {
  if (!summary || !summary.trim()) return '';
  return `
    <section id="about" class="pf-section pf-about">
      <h2 class="pf-section-title">About</h2>
      <p class="pf-summary">${escapeHtml(summary)}</p>
    </section>
  `;
}

/**
 * Renders the full portfolio HTML for the chosen template.
 */
export function renderPortfolioHTML(portfolio, { photoUrl = null, templateId = null, imageSrcOverride = null } = {}) {
  if (!portfolio) return '';
  const meta = getTemplateMeta(templateId || portfolio.templateId);
  const personal = portfolio.personal || {};
  const fullName = personal.fullName || 'Your Full Name';
  const headline = personal.headline || 'Student Portfolio';
  const image = resolvePortfolioImage(portfolio, photoUrl, imageSrcOverride);
  const styleAttr = accentVars(portfolio.accentColor || meta.defaultAccent);
  const noImageClass = image.mode === 'none' ? 'pf-no-image' : 'pf-has-image';

  // Two-column sidebar template
  if (meta.id === 'modern') {
    return `
      <div class="pf-doc pf-template-modern ${noImageClass}" style="${styleAttr}">
        <aside class="pf-sidebar">
          ${renderAvatarBlock(image, fullName)}
          <div class="pf-identity">
            <h1 class="pf-name">${escapeHtml(fullName)}</h1>
            <p class="pf-headline">${escapeHtml(headline)}</p>
          </div>
          <div class="pf-sidebar-block">
            <h2 class="pf-section-title">Contact</h2>
            ${renderContactItems(personal) || '<p class="pf-muted-empty">Add your contact details</p>'}
          </div>
          ${renderSkills(portfolio.skills, false)}
          ${renderLanguages(portfolio.languages)}
          ${renderInterests(portfolio.interests)}
        </aside>
        <main class="pf-main">
          ${renderAbout(personal.summary)}
          ${renderExperience(portfolio.experience)}
          ${renderProjects(portfolio.projects)}
          ${renderEducation(portfolio.education)}
          ${renderCertifications(portfolio.certifications)}
        </main>
      </div>
    `;
  }

  // Academic serif (education-first hierarchy)
  if (meta.id === 'academic') {
    return `
      <div class="pf-doc pf-template-academic ${noImageClass}" style="${styleAttr}">
        <header class="pf-header">
          <div class="pf-header-text">
            <h1 class="pf-name">${escapeHtml(fullName)}</h1>
            <p class="pf-headline">${escapeHtml(headline)}</p>
            ${renderContactItems(personal)}
          </div>
          ${renderAvatarBlock(image, fullName)}
        </header>
        <main class="pf-main">
          ${renderAbout(personal.summary)}
          ${renderEducation(portfolio.education)}
          ${renderProjects(portfolio.projects)}
          ${renderExperience(portfolio.experience)}
          ${renderCertifications(portfolio.certifications)}
          <div class="pf-two-col">
            ${renderSkills(portfolio.skills, true)}
            <div>
              ${renderLanguages(portfolio.languages)}
              ${renderInterests(portfolio.interests)}
            </div>
          </div>
        </main>
      </div>
    `;
  }

  // Creative bold (card grid + bottom two-column extras)
  if (meta.id === 'creative') {
    return `
      <div class="pf-doc pf-template-creative ${noImageClass}" style="${styleAttr}">
        <header class="pf-header">
          ${renderAvatarBlock(image, fullName)}
          <div class="pf-header-text">
            <h1 class="pf-name">${escapeHtml(fullName)}</h1>
            <p class="pf-headline">${escapeHtml(headline)}</p>
            ${renderContactItems(personal)}
          </div>
        </header>
        <main class="pf-main">
          ${renderAbout(personal.summary)}
          ${renderProjects(portfolio.projects)}
          <div class="pf-two-col">
            ${renderExperience(portfolio.experience)}
            ${renderEducation(portfolio.education)}
          </div>
          ${renderSkills(portfolio.skills, true)}
          <div class="pf-three-col">
            ${renderCertifications(portfolio.certifications)}
            ${renderLanguages(portfolio.languages)}
            ${renderInterests(portfolio.interests)}
          </div>
        </main>
      </div>
    `;
  }

  // Executive slate (formal dark header + structured layout)
  if (meta.id === 'executive') {
    return `
      <div class="pf-doc pf-template-executive ${noImageClass}" style="${styleAttr}">
        <header class="pf-header">
          <div class="pf-header-main">
            ${renderAvatarBlock(image, fullName)}
            <div class="pf-header-text">
              <h1 class="pf-name">${escapeHtml(fullName)}</h1>
              <p class="pf-headline">${escapeHtml(headline)}</p>
            </div>
          </div>
          ${renderContactItems(personal)}
        </header>
        <main class="pf-main">
          ${renderAbout(personal.summary)}
          <div class="pf-exec-grid">
            <div class="pf-exec-primary">
              ${renderExperience(portfolio.experience)}
              ${renderProjects(portfolio.projects)}
              ${renderEducation(portfolio.education)}
            </div>
            <div class="pf-exec-side">
              ${renderSkills(portfolio.skills, true)}
              ${renderCertifications(portfolio.certifications)}
              ${renderLanguages(portfolio.languages)}
              ${renderInterests(portfolio.interests)}
            </div>
          </div>
        </main>
      </div>
    `;
  }

  // Tech grid (developer aesthetic)
  if (meta.id === 'tech') {
    return `
      <div class="pf-doc pf-template-tech ${noImageClass}" style="${styleAttr}">
        <header class="pf-header">
          <div class="pf-header-left">
            <span class="pf-code-tag">&lt;portfolio /&gt;</span>
            <h1 class="pf-name">${escapeHtml(fullName)}</h1>
            <p class="pf-headline">${escapeHtml(headline)}</p>
            ${renderContactItems(personal)}
          </div>
          ${renderAvatarBlock(image, fullName)}
        </header>
        <main class="pf-main">
          ${renderAbout(personal.summary)}
          ${renderSkills(portfolio.skills, true)}
          ${renderProjects(portfolio.projects)}
          ${renderExperience(portfolio.experience)}
          <div class="pf-two-col">
            ${renderEducation(portfolio.education)}
            ${renderCertifications(portfolio.certifications)}
          </div>
          <div class="pf-two-col">
            ${renderLanguages(portfolio.languages)}
            ${renderInterests(portfolio.interests)}
          </div>
        </main>
      </div>
    `;
  }

  // Minimal classic (default)
  return `
    <div class="pf-doc pf-template-minimal ${noImageClass}" style="${styleAttr}">
      <header class="pf-header">
        ${renderAvatarBlock(image, fullName)}
        <div class="pf-header-text">
          <h1 class="pf-name">${escapeHtml(fullName)}</h1>
          <p class="pf-headline">${escapeHtml(headline)}</p>
          ${renderContactItems(personal)}
        </div>
      </header>
      <main class="pf-main">
        ${renderAbout(personal.summary)}
        ${renderEducation(portfolio.education)}
        ${renderExperience(portfolio.experience)}
        ${renderProjects(portfolio.projects)}
        ${renderSkills(portfolio.skills, true)}
        ${renderCertifications(portfolio.certifications)}
        <div class="pf-two-col">
          ${renderLanguages(portfolio.languages)}
          ${renderInterests(portfolio.interests)}
        </div>
      </main>
    </div>
  `;
}

export function ensureTemplateStylesheet(templateId, linkId = 'pf-template-stylesheet') {
  if (typeof document === 'undefined') return;
  const meta = getTemplateMeta(templateId);
  let link = document.getElementById(linkId);
  if (!link) {
    link = document.createElement('link');
    link.id = linkId;
    link.rel = 'stylesheet';
    document.head.appendChild(link);
  }
  if (link.getAttribute('href') !== meta.stylesheet) {
    link.setAttribute('href', meta.stylesheet);
  }
}
