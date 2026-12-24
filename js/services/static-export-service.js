/**
 * Static Website Export Service
 * Generates a completely independent, offline-ready static portfolio website
 * matching the student's selected template, accent color, avatar or uploaded photo.
 *
 * Exports:
 *  1. ZIP archive (`My-Portfolio/`): index.html, assets/style.css, assets/script.js,
 *     assets/profile-image.<ext>, assets/project-images/README.txt, README.txt
 *  2. Standalone single-file HTML with embedded CSS, JS, and base64 image asset
 *
 * Zero FolioCraft dashboard/editor UI, zero backend, zero external dependencies.
 */

import { generateId, slugify } from '../config/sample-data.js';
import { addBackupLog } from '../storage/indexeddb-adapter.js';
import { getSavedBackupDirectory, saveFileSmart } from '../storage/filesystem-adapter.js';
import { blobToDataUrl, extensionFromMime, getAvatarById } from './media-service.js';
import { getPortfolioPhotoAsset } from './portfolio-service.js';
import { escapeHtml, getTemplateMeta, renderPortfolioHTML } from './template-engine.js';
import { emitActivity } from './status-service.js';

function getJSZip(injected) {
  const Ctor = injected || (typeof globalThis !== 'undefined' ? globalThis.JSZip : null);
  if (!Ctor) {
    throw new Error('JSZip library is not loaded. Make sure js/vendor/jszip.min.js is included.');
  }
  return Ctor;
}

function safeHref(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) return `https://${trimmed}`;
  return '';
}

function displayLink(raw) {
  return String(raw || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/\/$/, '');
}

function hasAny(arr, predicate) {
  return Array.isArray(arr) && arr.some(predicate);
}

/**
 * Returns the ordered list of navigation links ONLY for sections that have content.
 */
export function getAvailableNavSections(portfolio) {
  const p = portfolio || {};
  const personal = p.personal || {};
  const nav = [{ id: 'home', label: 'Home' }];

  if (personal.summary && personal.summary.trim()) {
    nav.push({ id: 'about', label: 'About' });
  }
  if (hasAny(p.education, (e) => e && (e.institution || e.degree))) {
    nav.push({ id: 'education', label: 'Education' });
  }
  if (hasAny(p.experience, (x) => x && (x.organization || x.role))) {
    nav.push({ id: 'experience', label: 'Experience' });
  }
  if (hasAny(p.projects, (pr) => pr && (pr.title || pr.description))) {
    nav.push({ id: 'projects', label: 'Projects' });
  }
  if (hasAny(p.skills, (s) => s && s.name && s.name.trim())) {
    nav.push({ id: 'skills', label: 'Skills' });
  }
  if (hasAny(p.certifications, (c) => c && c.title && c.title.trim())) {
    nav.push({ id: 'certifications', label: 'Certifications' });
  }
  if (hasAny(p.achievements, (a) => (typeof a === 'string' ? a.trim() : a && (a.title || a.description)))) {
    nav.push({ id: 'achievements', label: 'Achievements' });
  }
  if (hasAny(p.languages, (l) => l && l.name && l.name.trim())) {
    nav.push({ id: 'languages', label: 'Languages' });
  }
  if (hasAny(p.interests, (i) => String(i || '').trim())) {
    nav.push({ id: 'interests', label: 'Interests' });
  }
  if (
    personal.email ||
    personal.phone ||
    personal.location ||
    personal.website ||
    personal.github ||
    personal.linkedin
  ) {
    nav.push({ id: 'contact', label: 'Contact' });
  }

  return nav;
}

function renderAchievementsSection(achievements = []) {
  const valid = (Array.isArray(achievements) ? achievements : []).filter((a) =>
    typeof a === 'string' ? a.trim() : a && (a.title || a.description)
  );
  if (!valid.length) return '';

  const itemsHtml = valid
    .map((a) => {
      if (typeof a === 'string') {
        return `<li class="export-ach-item">${escapeHtml(a)}</li>`;
      }
      return `
        <article class="pf-item">
          <div class="pf-item-head">
            <div>
              <h3 class="pf-item-title">${escapeHtml(a.title || 'Achievement')}</h3>
              ${a.issuer ? `<p class="pf-item-sub">${escapeHtml(a.issuer)}</p>` : ''}
            </div>
            ${a.year ? `<span class="pf-date">${escapeHtml(a.year)}</span>` : ''}
          </div>
          ${a.description ? `<p class="pf-item-body">${escapeHtml(a.description)}</p>` : ''}
        </article>
      `;
    })
    .join('');

  const isStrings = typeof valid[0] === 'string';
  return `
    <section id="achievements" class="export-extra-section pf-section">
      <h2 class="pf-section-title">Achievements</h2>
      ${isStrings ? `<ul class="export-ach-list">${itemsHtml}</ul>` : `<div class="pf-stack">${itemsHtml}</div>`}
    </section>
  `;
}

function renderContactFooterSection(personal = {}) {
  const links = [];
  if (personal.email) {
    links.push(`<a class="export-contact-pill" href="mailto:${escapeHtml(personal.email)}">&#9993; ${escapeHtml(personal.email)}</a>`);
  }
  if (personal.phone) {
    links.push(`<span class="export-contact-pill">&#9742; ${escapeHtml(personal.phone)}</span>`);
  }
  if (personal.location) {
    links.push(`<span class="export-contact-pill">&#9679; ${escapeHtml(personal.location)}</span>`);
  }
  const web = safeHref(personal.website);
  if (web) {
    links.push(`<a class="export-contact-pill" href="${escapeHtml(web)}" target="_blank" rel="noopener noreferrer">&#127760; ${escapeHtml(displayLink(personal.website))}</a>`);
  }
  const gh = safeHref(personal.github);
  if (gh) {
    links.push(`<a class="export-contact-pill" href="${escapeHtml(gh)}" target="_blank" rel="noopener noreferrer">GitHub: ${escapeHtml(displayLink(personal.github))}</a>`);
  }
  const li = safeHref(personal.linkedin);
  if (li) {
    links.push(`<a class="export-contact-pill" href="${escapeHtml(li)}" target="_blank" rel="noopener noreferrer">LinkedIn: ${escapeHtml(displayLink(personal.linkedin))}</a>`);
  }

  if (!links.length) return '';

  return `
    <section id="contact" class="export-contact-card" aria-label="Contact and social links">
      <h2 class="export-contact-title">Get in Touch</h2>
      <p class="export-contact-sub">Connect directly using any of the links below.</p>
      <div class="export-contact-grid">${links.join('')}</div>
    </section>
  `;
}

export function buildExportWrapperCss(accentColor = '#4f46e5') {
  return `
/* Exported Static Portfolio — Shared Layout, Navigation & Print Styles */
:root {
  --site-accent: ${accentColor};
  --site-bg: #f1f5f9;
  --site-surface: #ffffff;
  --site-border: #e2e8f0;
  --site-text: #0f172a;
  --site-muted: #64748b;
}

*, *::before, *::after { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  background: var(--site-bg);
  color: var(--site-text);
  font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

/* Sticky Top Navigation */
.export-nav {
  position: sticky;
  top: 0;
  z-index: 50;
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--site-border);
}

.export-nav-inner {
  max-width: 980px;
  margin: 0 auto;
  padding: 12px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.export-brand {
  font-weight: 800;
  font-size: 1rem;
  color: var(--site-text);
  text-decoration: none;
  letter-spacing: -0.02em;
  white-space: nowrap;
}

.export-nav-links {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}

.export-nav-links a {
  text-decoration: none;
  color: #475569;
  font-size: 0.85rem;
  font-weight: 600;
  padding: 6px 10px;
  border-radius: 6px;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.export-nav-links a:hover,
.export-nav-links a.active {
  background: rgba(15, 23, 42, 0.06);
  color: var(--site-accent);
}

.export-nav-toggle {
  display: none;
  border: 1px solid var(--site-border);
  background: #ffffff;
  color: var(--site-text);
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 1rem;
  cursor: pointer;
}

/* Main Portfolio Sheet */
.export-shell {
  max-width: 980px;
  margin: 28px auto 40px;
  padding: 0 18px;
}

.export-paper {
  background: #ffffff;
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid var(--site-border);
  box-shadow: 0 16px 40px rgba(15, 23, 42, 0.09);
}

.export-paper section[id] {
  scroll-margin-top: 76px;
}

.export-extra-section {
  background: #ffffff;
  padding: 20px 32px;
  border-top: 1px solid var(--site-border);
}

.export-extra-section .pf-section-title {
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--site-accent);
  margin: 0 0 10px;
}

.export-ach-list {
  margin: 0;
  padding-left: 20px;
  color: #334155;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* Contact & Social Card */
.export-contact-card {
  margin-top: 22px;
  background: #ffffff;
  border: 1px solid var(--site-border);
  border-top: 4px solid var(--site-accent);
  border-radius: 12px;
  padding: 26px 28px;
  text-align: center;
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.05);
  scroll-margin-top: 76px;
}

.export-contact-title {
  margin: 0 0 6px;
  font-size: 1.25rem;
  color: var(--site-text);
}

.export-contact-sub {
  margin: 0 0 16px;
  font-size: 0.9rem;
  color: var(--site-muted);
}

.export-contact-grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}

.export-contact-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 999px;
  background: #f8fafc;
  border: 1px solid var(--site-border);
  color: #1e293b;
  font-size: 0.85rem;
  font-weight: 600;
  text-decoration: none;
  transition: border-color 0.15s ease, color 0.15s ease, transform 0.12s ease;
}

a.export-contact-pill:hover {
  border-color: var(--site-accent);
  color: var(--site-accent);
  transform: translateY(-1px);
}

/* Footer */
.export-footer {
  max-width: 980px;
  margin: 0 auto 36px;
  padding: 0 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 0.82rem;
  color: var(--site-muted);
}

.export-footer-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.export-btn-link {
  border: 1px solid var(--site-border);
  background: #ffffff;
  color: #334155;
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 0.8rem;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}

.export-btn-link:hover {
  border-color: var(--site-accent);
  color: var(--site-accent);
}

@media (max-width: 780px) {
  .export-nav-toggle { display: inline-flex; }
  .export-nav-links {
    display: none;
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    background: #ffffff;
    border-bottom: 1px solid var(--site-border);
    padding: 10px 18px 14px;
    flex-direction: column;
    align-items: stretch;
    box-shadow: 0 12px 24px rgba(15, 23, 42, 0.1);
  }
  .export-nav-links.open { display: flex; }
  .export-shell { margin: 14px auto 28px; padding: 0 10px; }
  .export-contact-card { padding: 20px 16px; }
}

@page {
  size: A4 portrait;
  margin: 10mm;
}

@media print {
  body { background: #ffffff !important; }
  .export-nav, .export-footer, .export-contact-card { display: none !important; }
  .export-shell { margin: 0 !important; padding: 0 !important; max-width: none !important; }
  .export-paper { border: none !important; box-shadow: none !important; border-radius: 0 !important; }
  .pf-doc {
    box-shadow: none !important;
    border: none !important;
    margin: 0 !important;
    width: 100% !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
}
`;
}

export function buildExportScript() {
  return `/* Exported Static Portfolio — Navigation & Print Controls (No external deps) */
(function () {
  var toggleBtn = document.getElementById('export-nav-toggle');
  var navLinks = document.getElementById('export-nav-links');

  if (toggleBtn && navLinks) {
    toggleBtn.addEventListener('click', function () {
      var isOpen = navLinks.classList.toggle('open');
      toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    navLinks.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        navLinks.classList.remove('open');
        toggleBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  var printBtn = document.getElementById('export-print-btn');
  if (printBtn) {
    printBtn.addEventListener('click', function () {
      window.print();
    });
  }

  // Highlight active navigation link while scrolling
  if ('IntersectionObserver' in window && navLinks) {
    var anchors = Array.prototype.slice.call(navLinks.querySelectorAll('a[href^="#"]'));
    var sections = anchors
      .map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); })
      .filter(Boolean);

    if (sections.length > 0) {
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            var id = entry.target.getAttribute('id');
            anchors.forEach(function (a) {
              a.classList.toggle('active', a.getAttribute('href') === '#' + id);
            });
          }
        });
      }, { rootMargin: '-25% 0px -65% 0px' });

      sections.forEach(function (sec) { observer.observe(sec); });
    }
  }
})();
`;
}

/**
 * Generates the complete standalone or asset-linked HTML page for the exported portfolio.
 */
export function buildStaticWebsiteHtml({
  portfolio,
  templateCss = '',
  imageSrc = null,
  inlineAssets = false,
}) {
  const meta = getTemplateMeta(portfolio.templateId);
  const personal = portfolio.personal || {};
  const fullName = personal.fullName || portfolio.title || 'Student Portfolio';
  const headline = personal.headline || 'Student Portfolio';
  const accent = portfolio.accentColor || meta.defaultAccent;
  const year = new Date().getFullYear();

  const navItems = getAvailableNavSections(portfolio);
  const portfolioHtml = renderPortfolioHTML(portfolio, {
    photoUrl: imageSrc,
    templateId: meta.id,
    imageSrcOverride: imageSrc,
  });
  const achievementsHtml = renderAchievementsSection(portfolio.achievements);
  const contactHtml = renderContactFooterSection(personal);

  const combinedCss = `${buildExportWrapperCss(accent)}\n\n/* Template: ${meta.name} */\n${templateCss}`;
  const jsCode = buildExportScript();

  const styleTag = inlineAssets
    ? `<style>\n${combinedCss}\n  </style>`
    : `<link rel="stylesheet" href="./assets/style.css" />`;

  const scriptTag = inlineAssets
    ? `<script>\n${jsCode}\n  </script>`
    : `<script src="./assets/script.js"></script>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="description" content="${escapeHtml(`${fullName} — ${headline}`)}" />
  <title>${escapeHtml(fullName)} — Portfolio</title>
  ${styleTag}
</head>
<body id="home">
  <nav class="export-nav" aria-label="Portfolio navigation">
    <div class="export-nav-inner">
      <a href="#home" class="export-brand">${escapeHtml(fullName)}</a>
      <button type="button" class="export-nav-toggle" id="export-nav-toggle" aria-expanded="false" aria-label="Toggle navigation">&#9776;</button>
      <div class="export-nav-links" id="export-nav-links">
        ${navItems.map((item) => `<a href="#${escapeHtml(item.id)}">${escapeHtml(item.label)}</a>`).join('\n        ')}
      </div>
    </div>
  </nav>

  <div class="export-shell">
    <div class="export-paper">
      ${portfolioHtml}
      ${achievementsHtml}
    </div>
    ${contactHtml}
  </div>

  <footer class="export-footer">
    <span>&copy; ${year} ${escapeHtml(fullName)}</span>
    <div class="export-footer-actions">
      <button type="button" class="export-btn-link" id="export-print-btn">Print</button>
      <a href="#home" class="export-btn-link">Back to Top &uarr;</a>
    </div>
  </footer>

  ${scriptTag}
</body>
</html>
`;
}

export function buildReadmeText(portfolio, { profileImageFilename = null, templateName = '' } = {}) {
  const fullName = portfolio?.personal?.fullName || portfolio?.title || 'Student';
  return `${fullName} — Static Portfolio Website
================================================

Template: ${templateName || portfolio?.templateId || 'Default'}
Generated: ${new Date().toISOString().slice(0, 10)}

HOW TO VIEW OFFLINE
-------------------
1. Extract the ZIP folder completely (do not open directly from inside the ZIP preview).
2. Double-click "index.html" to open your portfolio in any modern browser.
3. No backend, database, server, or internet connection is required.

FOLDER STRUCTURE
----------------
My-Portfolio/
  index.html                  Your complete portfolio webpage
  assets/
    style.css                 Local template & responsive styles
    script.js                 Local smooth navigation & print helper
    ${profileImageFilename ? `${profileImageFilename.padEnd(26)}Profile image / avatar` : '(no profile image)        Text-only header selected'}
    project-images/           Optional folder for your project screenshots
  README.txt                  This guide

PRINTING OR SAVING AS PDF
-------------------------
Open index.html and click the "Print" button in the footer (or press Ctrl+P / Cmd+P).
Choose "Save as PDF" to generate a crisp printable copy.

OPTIONAL: HOST ONLINE FOR FREE
------------------------------
If you ever choose to share your portfolio online, upload this "My-Portfolio" folder to:
- GitHub Pages (free static hosting)
- Netlify Drop (drag & drop the extracted folder)
- Vercel (deploy as a static site)
`;
}

async function resolveProfileImageBytes(portfolio, { fetchFn = null, photoAsset = null } = {}) {
  const fetcher = fetchFn || (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);

  if (!portfolio || portfolio.imageMode === 'none') {
    return null;
  }

  if (portfolio.imageMode === 'photo') {
    const asset = photoAsset !== undefined ? photoAsset : await getPortfolioPhotoAsset(portfolio);
    if (asset && asset.blob) {
      const mimeType = asset.mimeType || asset.blob.type || 'image/png';
      const ext = extensionFromMime(mimeType);
      const buffer = typeof asset.blob.arrayBuffer === 'function'
        ? await asset.blob.arrayBuffer()
        : asset.blob;
      return {
        bytes: buffer,
        mimeType,
        filename: `profile-image.${ext}`,
        dataUrl: await blobToDataUrl(asset.blob),
      };
    }
  }

  // Built-in SVG avatar
  const avatar = getAvatarById(portfolio.avatarId);
  if (!fetcher) return null;
  const resp = await fetcher(avatar.path);
  if (!resp.ok) {
    throw new Error(`Could not load avatar asset: ${avatar.path}`);
  }
  const svgText = await resp.text();
  const svgBlob = new Blob([svgText], { type: 'image/svg+xml' });
  return {
    bytes: svgText,
    mimeType: 'image/svg+xml',
    filename: 'profile-image.svg',
    dataUrl: `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgText)))}`,
    blob: svgBlob,
  };
}

async function resolveTemplateCss(templateId, { fetchFn = null, templateCssText = null } = {}) {
  if (typeof templateCssText === 'string') return templateCssText;
  const meta = getTemplateMeta(templateId);
  const fetcher = fetchFn || (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
  if (!fetcher) {
    throw new Error(`Cannot load template stylesheet: ${meta.stylesheet}`);
  }
  const resp = await fetcher(meta.stylesheet);
  if (!resp.ok) {
    throw new Error(`Failed to read template stylesheet (${meta.stylesheet}).`);
  }
  return resp.text();
}

/**
 * Builds the downloadable Static Website ZIP Blob (`My-Portfolio/...`).
 */
export async function createStaticWebsiteZipBlob(portfolio, {
  JSZipCtor = null,
  fetchFn = null,
  templateCssText = null,
  photoAsset = undefined,
} = {}) {
  if (!portfolio) throw new Error('No portfolio provided.');
  const JSZipLib = getJSZip(JSZipCtor);
  const meta = getTemplateMeta(portfolio.templateId);

  const templateCss = await resolveTemplateCss(meta.id, { fetchFn, templateCssText });
  const profileImage = await resolveProfileImageBytes(portfolio, { fetchFn, photoAsset });
  const imageSrc = profileImage ? `./assets/${profileImage.filename}` : null;
  const accent = portfolio.accentColor || meta.defaultAccent;

  const html = buildStaticWebsiteHtml({
    portfolio,
    templateCss,
    imageSrc,
    inlineAssets: false,
  });
  const combinedCss = `${buildExportWrapperCss(accent)}\n\n/* Template: ${meta.name} */\n${templateCss}`;
  const jsCode = buildExportScript();
  const readme = buildReadmeText(portfolio, {
    profileImageFilename: profileImage ? profileImage.filename : null,
    templateName: meta.name,
  });

  const zip = new JSZipLib();
  const root = zip.folder('My-Portfolio');
  const assets = root.folder('assets');
  const projectImages = assets.folder('project-images');

  root.file('index.html', html);
  root.file('README.txt', readme);
  assets.file('style.css', combinedCss);
  assets.file('script.js', jsCode);
  projectImages.file(
    'README.txt',
    'Optional folder for storing your own project screenshots (e.g., project-1.png).\n'
  );

  if (profileImage) {
    assets.file(profileImage.filename, profileImage.bytes);
  }

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const filename = `${slugify(portfolio.personal?.fullName || portfolio.title, 'my')}_Static_Website.zip`;
  return {
    zipBlob,
    filename,
    folderName: 'My-Portfolio',
    profileImageFilename: profileImage ? profileImage.filename : null,
    html,
  };
}

/**
 * Builds a single standalone HTML file with embedded CSS, JS, and base64 image.
 */
export async function createStandaloneHtmlBlob(portfolio, {
  fetchFn = null,
  templateCssText = null,
  photoAsset = undefined,
} = {}) {
  if (!portfolio) throw new Error('No portfolio provided.');
  const meta = getTemplateMeta(portfolio.templateId);
  const templateCss = await resolveTemplateCss(meta.id, { fetchFn, templateCssText });
  const profileImage = await resolveProfileImageBytes(portfolio, { fetchFn, photoAsset });
  const imageSrc = profileImage ? profileImage.dataUrl : null;

  const html = buildStaticWebsiteHtml({
    portfolio,
    templateCss,
    imageSrc,
    inlineAssets: true,
  });

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const filename = `${slugify(portfolio.personal?.fullName || portfolio.title, 'my')}_Portfolio_Standalone.html`;
  return { blob, filename, html };
}

export async function exportStaticWebsiteZip(portfolio, { dirHandle = null, useFolder = true } = {}) {
  const { zipBlob, filename, profileImageFilename } = await createStaticWebsiteZipBlob(portfolio);
  const resolvedDir = dirHandle || (useFolder ? await getSavedBackupDirectory() : null);
  const result = await saveFileSmart({
    filename,
    blob: zipBlob,
    dirHandle: resolvedDir,
    useFolder,
  });

  await addBackupLog({
    id: generateId('bk'),
    type: 'static-website-zip',
    scope: 'single',
    method: result.method,
    filename: result.filename,
    folderName: result.folderName || null,
    portfolioCount: 1,
    photoCount: profileImageFilename ? 1 : 0,
    createdAt: new Date().toISOString(),
    status: 'success',
  });

  emitActivity({
    level: 'success',
    title: 'Static Website ZIP Exported',
    message:
      result.method === 'folder'
        ? `Saved ${filename} to folder "${result.folderName}". Extract and open index.html.`
        : `Downloaded ${filename}. Extract the ZIP and click index.html to view offline.`,
    durationMs: 6000,
  });

  return result;
}

export async function exportStandaloneHtml(portfolio, { dirHandle = null, useFolder = true } = {}) {
  const { blob, filename } = await createStandaloneHtmlBlob(portfolio);
  const resolvedDir = dirHandle || (useFolder ? await getSavedBackupDirectory() : null);
  const result = await saveFileSmart({
    filename,
    blob,
    dirHandle: resolvedDir,
    useFolder,
  });

  await addBackupLog({
    id: generateId('bk'),
    type: 'static-website-html',
    scope: 'single',
    method: result.method,
    filename: result.filename,
    folderName: result.folderName || null,
    portfolioCount: 1,
    createdAt: new Date().toISOString(),
    status: 'success',
  });

  emitActivity({
    level: 'success',
    title: 'Standalone HTML Downloaded',
    message:
      result.method === 'folder'
        ? `Saved ${filename} to folder "${result.folderName}".`
        : `Downloaded ${filename} — double-click to view offline anywhere.`,
    durationMs: 6000,
  });

  return result;
}
