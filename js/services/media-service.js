/**
 * Media Service — Built-in avatars, photo upload validation, and Canvas resizing.
 * Produces compact binary Blobs for IndexedDB storage (never uploads anywhere).
 */

import { AVATARS, MAX_PHOTO_DIMENSION, MAX_UPLOAD_BYTES, PHOTO_QUALITY } from '../config/constants.js';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export function getAvatarCatalog() {
  return AVATARS;
}

export function getAvatarById(avatarId) {
  return AVATARS.find((a) => a.id === avatarId) || AVATARS[0];
}

export function validateImageFile(file) {
  if (!file) {
    return { valid: false, error: 'No file selected.' };
  }
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return { valid: false, error: 'Please select a JPG, PNG, WebP, or GIF image.' };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { valid: false, error: 'Image is larger than 10 MB. Please choose a smaller photo.' };
  }
  return { valid: true, error: null };
}

/**
 * Resizes and compresses an uploaded image locally using HTML5 <canvas>.
 * Returns { blob, mimeType, filename, width, height }.
 */
export function compressImageFile(file, maxDimension = MAX_PHOTO_DIMENSION, quality = PHOTO_QUALITY) {
  const check = validateImageFile(file);
  if (!check.valid) {
    return Promise.reject(new Error(check.error));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const outputMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const ext = outputMime === 'image/png' ? 'png' : 'jpg';
        const safeName = (file.name || 'photo').replace(/\.[^/.]+$/, '').replace(/[^a-z0-9_-]/gi, '_') || 'photo';

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Failed to process image on this browser.'));
              return;
            }
            resolve({
              blob,
              mimeType: outputMime,
              filename: `${safeName}.${ext}`,
              width,
              height,
            });
          },
          outputMime,
          outputMime === 'image/jpeg' ? quality : undefined
        );
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export async function blobToDataUrl(blob) {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to convert image blob to Data URL.'));
      reader.readAsDataURL(blob);
    });
  }
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const mime = blob.type || 'image/jpeg';
  return `data:${mime};base64,${btoa(binary)}`;
}

export function dataUrlToBlob(dataUrl) {
  const parts = String(dataUrl).split(',');
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(parts[1] || '');
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function createObjectUrl(blob) {
  if (!blob || typeof URL === 'undefined') return null;
  return URL.createObjectURL(blob);
}

export function revokeObjectUrl(url) {
  if (url && typeof URL !== 'undefined' && url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}

export function extensionFromMime(mimeType) {
  const map = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  };
  return map[String(mimeType || '').toLowerCase()] || 'jpg';
}

export function mimeFromFilename(filename) {
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}
