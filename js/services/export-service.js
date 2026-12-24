/**
 * Export Service — Print and PDF generation using local html2pdf.bundle.min.js.
 * Zero external transmission: all rendering happens locally in the browser.
 */

import { slugify } from '../config/sample-data.js';
import { getPortfolioPhotoAsset } from './portfolio-service.js';
import { blobToDataUrl } from './media-service.js';
import { ensureTemplateStylesheet, getTemplateMeta, renderPortfolioHTML } from './template-engine.js';
import { emitActivity } from './status-service.js';

function getHtml2Pdf() {
  return typeof globalThis !== 'undefined' ? globalThis.html2pdf : null;
}

export function printPortfolio() {
  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print();
  }
}

export function buildPdfFilename(portfolio) {
  const name = slugify(portfolio?.personal?.fullName || portfolio?.title || 'student', 'student');
  return `${name}_Portfolio.pdf`;
}

function pdfOptions(filename) {
  return {
    margin: [6, 6, 6, 6],
    filename,
    image: { type: 'jpeg', quality: 0.95 },
    html2canvas: {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
    },
    jsPDF: {
      unit: 'mm',
      format: 'a4',
      orientation: 'portrait',
    },
    pagebreak: {
      mode: ['avoid-all', 'css', 'legacy'],
    },
  };
}

/**
 * Generates and downloads a PDF directly from an existing rendered DOM element.
 */
export async function downloadPdfFromElement(element, portfolio) {
  const html2pdf = getHtml2Pdf();
  if (!html2pdf) {
    emitActivity({
      level: 'warning',
      title: 'Using Browser Print-to-PDF',
      message: 'Local PDF helper not loaded; opening the Print dialog where you can choose "Save as PDF".',
    });
    printPortfolio();
    return { method: 'print-fallback' };
  }

  const filename = buildPdfFilename(portfolio);
  emitActivity({
    level: 'info',
    title: 'Generating PDF…',
    message: `Preparing ${filename} locally on your device.`,
    durationMs: 2500,
  });

  try {
    await html2pdf().set(pdfOptions(filename)).from(element).save();
    emitActivity({
      level: 'success',
      title: 'PDF Downloaded',
      message: `Saved ${filename} to your Downloads folder.`,
    });
    return { method: 'html2pdf', filename };
  } catch (err) {
    console.warn('html2pdf export failed, falling back to print:', err);
    emitActivity({
      level: 'warning',
      title: 'PDF Fallback',
      message: 'Could not render PDF directly. Opening Print dialog — select "Save as PDF".',
    });
    printPortfolio();
    return { method: 'print-fallback' };
  }
}

/**
 * Loads a temporary stylesheet, renders the portfolio off-screen, and returns a PDF Blob
 * suitable for bundling inside a ZIP backup archive.
 */
export async function generatePortfolioPdfBlob(portfolio) {
  const html2pdf = getHtml2Pdf();
  if (!html2pdf || typeof document === 'undefined') {
    return null;
  }

  let photoUrl = null;
  if (portfolio.imageMode === 'photo' && portfolio.photoAssetId) {
    const asset = await getPortfolioPhotoAsset(portfolio);
    if (asset && asset.blob) {
      photoUrl = await blobToDataUrl(asset.blob);
    }
  }

  const meta = getTemplateMeta(portfolio.templateId);
  const tempLinkId = 'spg-temp-pdf-style';
  ensureTemplateStylesheet(meta.id, tempLinkId);

  // Brief yield so stylesheet applies cleanly before html2canvas snapshot
  await new Promise((resolve) => setTimeout(resolve, 120));

  const wrapper = document.createElement('div');
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-10000px';
  wrapper.style.top = '0';
  wrapper.style.width = '210mm';
  wrapper.style.background = '#ffffff';
  wrapper.style.zIndex = '-1';
  wrapper.innerHTML = renderPortfolioHTML(portfolio, { photoUrl, templateId: meta.id });
  document.body.appendChild(wrapper);

  try {
    const target = wrapper.firstElementChild || wrapper;
    const filename = buildPdfFilename(portfolio);
    const worker = html2pdf().set(pdfOptions(filename)).from(target).toPdf();
    const pdfBlob = await worker.output('blob');
    return pdfBlob;
  } finally {
    wrapper.remove();
    const tempLink = document.getElementById(tempLinkId);
    if (tempLink) tempLink.remove();
  }
}
