/**
 * Comprehensive Automated Tests for Static Website Export (ZIP & Standalone HTML).
 * Run with: node tests/static-export-tests.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// Load real local vendored JSZip
const jszipCode = fs.readFileSync(path.join(ROOT, 'js/vendor/jszip.min.js'), 'utf8');
const jszipCtx = {
  module: { exports: {} },
  exports: {},
  setTimeout,
  clearTimeout,
  setImmediate,
  clearImmediate,
  Uint8Array,
  ArrayBuffer,
  Blob,
  Promise,
  console,
};
vm.createContext(jszipCtx);
vm.runInContext(jszipCode, jszipCtx);
const JSZip = jszipCtx.JSZip || jszipCtx.module.exports;
globalThis.JSZip = JSZip;

// Local disk fetch shim for same-origin static assets (used only in Node tests)
const localFetch = async (relPath) => {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return { ok: false, status: 404, text: async () => '' };
  const text = fs.readFileSync(full, 'utf8');
  return { ok: true, status: 200, text: async () => text };
};

const { TEMPLATES } = await import('../js/config/constants.js');
const { createEmptyPortfolio, createSamplePortfolio } = await import('../js/config/sample-data.js');
const {
  createStandaloneHtmlBlob,
  createStaticWebsiteZipBlob,
  getAvailableNavSections,
} = await import('../js/services/static-export-service.js');

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, passed: true });
    console.log(`  PASS  ${name}`);
  } catch (err) {
    results.push({ name, passed: false, err });
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err.stack || err.message}`);
  }
}

console.log('\n=== Static Website Export Tests (ZIP & Standalone HTML) ===\n');

const fullPortfolio = createSamplePortfolio({
  achievements: [
    { title: 'Smart India Hackathon Finalist', issuer: 'AICTE', year: '2026', description: 'Top 5 nationwide team.' },
  ],
});

await test('1. ZIP export produces exact My-Portfolio/ structure & extracts cleanly (avatar mode)', async () => {
  const { zipBlob, filename, folderName, profileImageFilename } = await createStaticWebsiteZipBlob(fullPortfolio, {
    JSZipCtor: JSZip,
    fetchFn: localFetch,
    photoAsset: null,
  });

  assert.equal(folderName, 'My-Portfolio');
  assert.ok(filename.endsWith('_Static_Website.zip'));
  assert.equal(profileImageFilename, 'profile-image.svg');

  const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
  const expectedFiles = [
    'My-Portfolio/index.html',
    'My-Portfolio/README.txt',
    'My-Portfolio/assets/style.css',
    'My-Portfolio/assets/script.js',
    'My-Portfolio/assets/profile-image.svg',
    'My-Portfolio/assets/project-images/README.txt',
  ];
  for (const f of expectedFiles) {
    assert.ok(zip.file(f), `ZIP missing required file: ${f}`);
  }

  const indexHtml = await zip.file('My-Portfolio/index.html').async('string');
  assert.ok(indexHtml.includes('href="./assets/style.css"'), 'index.html must link relative style.css');
  assert.ok(indexHtml.includes('src="./assets/script.js"'), 'index.html must link relative script.js');
  assert.ok(indexHtml.includes('src="./assets/profile-image.svg"'), 'index.html must link relative profile avatar');
  assert.ok(!indexHtml.includes('type="module"'), 'script must be classic script for direct file:// opening');

  // Verify generated script.js has valid JS syntax
  const jsText = await zip.file('My-Portfolio/assets/script.js').async('string');
  const tmpJs = path.join(ROOT, 'tests', '.tmp-export-script.js');
  fs.writeFileSync(tmpJs, jsText, 'utf8');
  try {
    execFileSync(process.execPath, ['--check', tmpJs]);
  } finally {
    fs.unlinkSync(tmpJs);
  }
});

await test('2. Uploaded PNG photo is exported as assets/profile-image.png with exact bytes', async () => {
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  const photoAsset = {
    blob: new Blob([pngBytes], { type: 'image/png' }),
    mimeType: 'image/png',
    filename: 'uploaded.png',
  };
  const pf = { ...fullPortfolio, imageMode: 'photo', photoAssetId: 'img_test' };
  const { zipBlob, profileImageFilename } = await createStaticWebsiteZipBlob(pf, {
    JSZipCtor: JSZip,
    fetchFn: localFetch,
    photoAsset,
  });

  assert.equal(profileImageFilename, 'profile-image.png');
  const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
  const extractedBytes = await zip.file('My-Portfolio/assets/profile-image.png').async('uint8array');
  assert.deepEqual(extractedBytes, pngBytes, 'Exported profile-image.png bytes must match uploaded PNG');
});

await test('3. No-image mode omits profile image file and removes <img> tags', async () => {
  const pf = { ...fullPortfolio, imageMode: 'none' };
  const { zipBlob, profileImageFilename, html } = await createStaticWebsiteZipBlob(pf, {
    JSZipCtor: JSZip,
    fetchFn: localFetch,
    photoAsset: null,
  });
  assert.equal(profileImageFilename, null);
  assert.ok(!html.includes('<img '), 'Exported HTML must not contain <img> in no-image mode');
  assert.ok(html.includes('pf-no-image'), 'Exported HTML must keep pf-no-image class');

  const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
  const imgFiles = zip.file(/profile-image/i);
  assert.equal(imgFiles.length, 0, 'No profile-image file should be written in no-image mode');
});

await test('4. All 6 templates preserve layout class, styles & CSS responsiveness', async () => {
  for (const t of TEMPLATES) {
    const pf = { ...fullPortfolio, templateId: t.id, accentColor: t.defaultAccent };
    const { zipBlob, html } = await createStaticWebsiteZipBlob(pf, {
      JSZipCtor: JSZip,
      fetchFn: localFetch,
      photoAsset: null,
    });
    assert.ok(html.includes(`pf-template-${t.id}`), `Template ${t.id} wrapper class missing`);
    const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
    const css = await zip.file('My-Portfolio/assets/style.css').async('string');
    assert.ok(css.includes(`.pf-template-${t.id}`), `Template ${t.id} CSS missing from assets/style.css`);
    assert.ok(css.includes('@media (max-width: 780px)'), 'Responsive nav media query missing');
    assert.ok(css.includes('@media print'), 'Print stylesheet rules missing');
  }
});

await test('5. Full portfolio displays all sections with matching anchor navigation; empty sections omitted', async () => {
  const navFull = getAvailableNavSections(fullPortfolio).map((n) => n.id);
  for (const id of ['home', 'about', 'education', 'experience', 'projects', 'skills', 'certifications', 'achievements', 'languages', 'interests', 'contact']) {
    assert.ok(navFull.includes(id), `Full portfolio nav missing #${id}`);
  }

  const { html: fullHtml } = await createStaticWebsiteZipBlob(fullPortfolio, {
    JSZipCtor: JSZip,
    fetchFn: localFetch,
    photoAsset: null,
  });
  for (const id of navFull) {
    assert.ok(fullHtml.includes(`id="${id}"`), `Exported HTML missing anchor target id="${id}"`);
  }

  const minimalPf = createEmptyPortfolio({
    imageMode: 'none',
    personal: { fullName: 'Minimal Student', headline: 'Freshman', email: 'min@example.edu' },
  });
  const navMin = getAvailableNavSections(minimalPf).map((n) => n.id);
  assert.deepEqual(navMin, ['home', 'contact'], 'Only non-empty sections should appear in navigation');

  const { html: minHtml } = await createStaticWebsiteZipBlob(minimalPf, {
    JSZipCtor: JSZip,
    fetchFn: localFetch,
    photoAsset: null,
  });
  assert.ok(!minHtml.includes('id="projects"'), 'Empty Projects section must be omitted');
  assert.ok(!minHtml.includes('id="achievements"'), 'Empty Achievements section must be omitted');
  assert.ok(!minHtml.includes('id="education"'), 'Empty Education section must be omitted');
});

await test('6. Zero FolioCraft UI leakage & zero external dependencies in exported files', async () => {
  const { zipBlob, html } = await createStaticWebsiteZipBlob(fullPortfolio, {
    JSZipCtor: JSZip,
    fetchFn: localFetch,
    photoAsset: null,
  });
  const forbidden = [
    'FolioCraft',
    'Quick Edit',
    'Full Editor',
    'builder.html',
    'dashboard.html',
    'preview.html',
    'indexedDB',
    'localStorage',
    'cdnjs.',
    'unpkg.com',
    'fonts.googleapis',
    'firebase',
  ];
  for (const token of forbidden) {
    assert.ok(!html.includes(token), `Exported index.html must not contain "${token}"`);
  }
  const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
  const css = await zip.file('My-Portfolio/assets/style.css').async('string');
  assert.ok(!/https?:\/\/(cdn|unpkg|cdnjs|fonts\.google)/i.test(css), 'Exported CSS must have zero external URLs');
  const readme = await zip.file('My-Portfolio/README.txt').async('string');
  assert.ok(readme.includes('index.html'), 'README.txt must instruct opening index.html');
});

await test('7. Standalone single-file HTML embeds CSS, JS, and base64 image with zero relative asset deps', async () => {
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
  const pf = { ...fullPortfolio, imageMode: 'photo', photoAssetId: 'img_1' };
  const { blob, filename, html } = await createStandaloneHtmlBlob(pf, {
    fetchFn: localFetch,
    photoAsset: { blob: new Blob([pngBytes], { type: 'image/png' }), mimeType: 'image/png', filename: 'me.png' },
  });

  assert.ok(filename.endsWith('_Portfolio_Standalone.html'));
  assert.ok(blob.size > 2000, 'Standalone HTML should contain embedded styles, scripts & content');
  assert.ok(html.includes('<style>'), 'Standalone HTML must embed CSS inline');
  assert.ok(html.includes('<script>'), 'Standalone HTML must embed JS inline');
  assert.ok(html.includes('data:image/png;base64,'), 'Standalone HTML must embed photo as base64 data URI');
  assert.ok(!html.includes('./assets/style.css'), 'Standalone HTML must not reference external ./assets/style.css');
  assert.ok(!html.includes('./assets/script.js'), 'Standalone HTML must not reference external ./assets/script.js');

  // Also check avatar mode embeds SVG as base64 data URI
  const { html: avatarHtml } = await createStandaloneHtmlBlob(fullPortfolio, {
    fetchFn: localFetch,
    photoAsset: null,
  });
  assert.ok(avatarHtml.includes('data:image/svg+xml;base64,'), 'Standalone HTML must embed built-in SVG avatar as base64');
  assert.ok(!avatarHtml.includes('assets/avatars/'), 'Standalone HTML must not reference local assets/avatars/ path');
});

await test('8. XSS sanitization applies to exported nav brand, meta description & achievements', async () => {
  const xssPf = createEmptyPortfolio({
    imageMode: 'none',
    personal: { fullName: '<script>alert(1)</script>', headline: '"><img src=x onerror=alert(2)>', email: 'a@b.com' },
    achievements: ['<img src=x onerror=alert(3)>'],
  });
  const { html } = await createStaticWebsiteZipBlob(xssPf, {
    JSZipCtor: JSZip,
    fetchFn: localFetch,
    photoAsset: null,
  });
  assert.ok(!html.includes('<script>alert(1)</script>'), 'Script tag in name must be escaped');
  assert.ok(!html.includes('<img src=x onerror=alert(3)>'), 'HTML injection in achievements must be escaped');
});

const failed = results.filter((r) => !r.passed);
console.log(`\n=== Results: ${results.length - failed.length}/${results.length} passed ===\n`);
if (failed.length > 0) process.exit(1);
