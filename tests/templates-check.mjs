/**
 * Template Engine & Asset Integrity Verification.
 * Run with: node tests/templates-check.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const { TEMPLATES, AVATARS } = await import('../js/config/constants.js');
const { createSamplePortfolio, createEmptyPortfolio } = await import('../js/config/sample-data.js');
const { renderPortfolioHTML } = await import('../js/services/template-engine.js');

console.log('\n=== Template Rendering, Security & Asset Checks ===\n');

// 1. All 6 templates exist with separate stylesheets
assert.equal(TEMPLATES.length, 6, 'Expected 6 templates');
for (const t of TEMPLATES) {
  const cssPath = path.join(ROOT, t.stylesheet);
  assert.ok(fs.existsSync(cssPath), `Missing template stylesheet: ${t.stylesheet}`);
}
console.log('  PASS  All 6 template stylesheets exist');

// 2. All 8 SVG avatars exist
assert.equal(AVATARS.length, 8, 'Expected 8 avatars');
for (const av of AVATARS) {
  const avPath = path.join(ROOT, av.path);
  assert.ok(fs.existsSync(avPath), `Missing avatar asset: ${av.path}`);
}
console.log('  PASS  All 8 SVG avatar files exist');

// 3. Render every template in all 3 image modes (avatar, photo, none)
const sample = createSamplePortfolio();
for (const t of TEMPLATES) {
  const htmlAvatar = renderPortfolioHTML({ ...sample, imageMode: 'avatar' }, { templateId: t.id });
  assert.ok(htmlAvatar.includes(`pf-template-${t.id}`), `${t.id} missing wrapper class`);
  assert.ok(htmlAvatar.includes('Aarav Sharma'), `${t.id} missing student name`);
  assert.ok(htmlAvatar.includes('Languages'), `${t.id} missing Languages section`);
  assert.ok(htmlAvatar.includes('Interests'), `${t.id} missing Interests section`);
  assert.ok(htmlAvatar.includes('assets/avatars/'), `${t.id} missing avatar src`);
  assert.ok(!htmlAvatar.includes('&amp;middot;'), `${t.id} must not double-escape &middot;`);

  const htmlPhoto = renderPortfolioHTML({ ...sample, imageMode: 'photo' }, { templateId: t.id, photoUrl: 'blob:test-photo' });
  assert.ok(htmlPhoto.includes('blob:test-photo'), `${t.id} missing photo src`);

  const htmlNone = renderPortfolioHTML({ ...sample, imageMode: 'none' }, { templateId: t.id });
  assert.ok(htmlNone.includes('pf-no-image'), `${t.id} missing pf-no-image class`);
  assert.ok(!htmlNone.includes('<img '), `${t.id} should not render <img> in none mode`);

  const htmlEmpty = renderPortfolioHTML(createEmptyPortfolio({ personal: { fullName: 'Test Only' } }), { templateId: t.id });
  assert.ok(!htmlEmpty.includes('Certifications'), `${t.id} should hide empty Certifications`);
  assert.ok(!htmlEmpty.includes('Experience &amp; Internships'), `${t.id} should hide empty Experience`);
}
console.log('  PASS  All 6 templates render avatar, photo, no-image & empty states');

// 4. XSS escaping check
const xssPortfolio = createEmptyPortfolio({
  personal: {
    fullName: '<script>alert(1)</script>',
    summary: '"><img src=x onerror=alert(2)>',
    website: 'javascript:alert(3)',
  },
});
const xssHtml = renderPortfolioHTML(xssPortfolio, { templateId: 'minimal' });
assert.ok(!xssHtml.includes('<script>'), 'Script tag must be escaped');
assert.ok(!xssHtml.includes('<img src=x'), 'Injected img tag must be escaped');
assert.ok(xssHtml.includes('&lt;img src=x'), 'Escaped img text should be rendered safely');
assert.ok(!xssHtml.includes('javascript:alert'), 'javascript: URL must be rejected');
console.log('  PASS  HTML & URL XSS sanitization verified');

// 5. Verify all HTML pages have CSP connect-src 'none' and reference existing local files
const htmlPages = ['index.html', 'home.html', 'dashboard.html', 'builder.html', 'templates.html', 'preview.html'];
for (const page of htmlPages) {
  const full = path.join(ROOT, page);
  assert.ok(fs.existsSync(full), `Missing HTML page: ${page}`);
  const content = fs.readFileSync(full, 'utf8');
  const allowedCsp = page === 'preview.html' ? "connect-src 'self'" : "connect-src 'none'";
  assert.ok(content.includes(allowedCsp), `${page} missing strict CSP ${allowedCsp}`);
  assert.ok(!/https?:\/\/(cdn|unpkg|cdnjs|fonts\.google|firebase|mongodb)/i.test(content), `${page} must not reference external CDNs or cloud services`);

  const refs = [...content.matchAll(/(?:href|src)="([^"#?]+)"/g)].map((m) => m[1]);
  for (const ref of refs) {
    if (/^(mailto:|https?:|data:|blob:)/.test(ref)) continue;
    assert.ok(fs.existsSync(path.join(ROOT, ref)), `${page} references missing local file: ${ref}`);
  }
}
console.log('  PASS  All 6 HTML pages have strict CSP, zero external CDNs, and valid local refs');

// 6. Verify local vendor files exist and are non-empty
for (const vendor of ['js/vendor/jszip.min.js', 'js/vendor/html2pdf.bundle.min.js']) {
  const stat = fs.statSync(path.join(ROOT, vendor));
  assert.ok(stat.size > 10000, `${vendor} looks unexpectedly small`);
}
console.log('  PASS  Local vendor bundles verified in js/vendor/\n');
