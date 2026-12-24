/**
 * Portfolio Service — Business logic, validation, normalization & CRUD.
 * Talks exclusively to storage adapters (never directly to DOM).
 */

import {
  BACKUP_REMINDER_DAYS,
  PREF_KEYS,
  SCHEMA_VERSION,
  TEMPLATES,
} from '../config/constants.js';
import { createEmptyPortfolio, generateId } from '../config/sample-data.js';
import {
  clearAllStores,
  deleteAsset,
  deleteAssetsByPortfolio,
  deletePortfolioAndAssets,
  getAllAssets,
  getAllPortfolios,
  getAsset,
  getAssetsByPortfolio,
  getPortfolio as dbGetPortfolio,
  saveAsset,
  savePortfolio as dbSavePortfolio,
} from '../storage/indexeddb-adapter.js';
import {
  clearAllPrefs,
  getActivePortfolioId,
  getDefaultTemplate,
  getLastBackupAt,
  getPref,
  setActivePortfolioId,
  setPref,
} from '../storage/prefs-store.js';
import { emitSaveStatus } from './status-service.js';

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeArrayItems(arr, mapper) {
  if (!Array.isArray(arr)) return [];
  return arr.map(mapper).filter(Boolean);
}

/**
 * Ensures any portfolio record (fresh, edited, or imported) conforms cleanly to current schema.
 */
export function normalizePortfolio(raw = {}) {
  const base = createEmptyPortfolio();
  const validTemplateIds = new Set(TEMPLATES.map((t) => t.id));
  const templateId = validTemplateIds.has(raw.templateId) ? raw.templateId : base.templateId;
  const imageMode = ['photo', 'avatar', 'none'].includes(raw.imageMode) ? raw.imageMode : 'avatar';
  const personalRaw = raw.personal && typeof raw.personal === 'object' ? raw.personal : {};

  const now = new Date().toISOString();
  const normalized = {
    id: cleanString(raw.id) || generateId('pf'),
    schemaVersion: Number(raw.schemaVersion) || SCHEMA_VERSION,
    title: cleanString(raw.title) || cleanString(personalRaw.fullName) || 'Untitled Portfolio',
    templateId,
    accentColor: cleanString(raw.accentColor) || base.accentColor,
    imageMode,
    avatarId: cleanString(raw.avatarId) || base.avatarId,
    photoAssetId: raw.photoAssetId || null,
    personal: {
      fullName: String(personalRaw.fullName ?? ''),
      headline: String(personalRaw.headline ?? ''),
      email: String(personalRaw.email ?? ''),
      phone: String(personalRaw.phone ?? ''),
      location: String(personalRaw.location ?? ''),
      summary: String(personalRaw.summary ?? ''),
      website: String(personalRaw.website ?? ''),
      github: String(personalRaw.github ?? ''),
      linkedin: String(personalRaw.linkedin ?? ''),
    },
    education: normalizeArrayItems(raw.education, (e) => {
      if (!e || typeof e !== 'object') return null;
      return {
        id: cleanString(e.id) || generateId('edu'),
        institution: String(e.institution ?? ''),
        degree: String(e.degree ?? ''),
        field: String(e.field ?? ''),
        startYear: String(e.startYear ?? ''),
        endYear: String(e.endYear ?? ''),
        gpa: String(e.gpa ?? ''),
        highlights: String(e.highlights ?? ''),
      };
    }),
    skills: normalizeArrayItems(raw.skills, (s) => {
      if (typeof s === 'string') {
        const name = s.trim();
        return name ? { id: generateId('sk'), name, category: 'Technical' } : null;
      }
      if (!s || typeof s !== 'object') return null;
      return {
        id: cleanString(s.id) || generateId('sk'),
        name: String(s.name ?? ''),
        category: String(s.category ?? 'Technical'),
      };
    }),
    projects: normalizeArrayItems(raw.projects, (p) => {
      if (!p || typeof p !== 'object') return null;
      return {
        id: cleanString(p.id) || generateId('pr'),
        title: String(p.title ?? ''),
        techStack: String(p.techStack ?? ''),
        role: String(p.role ?? ''),
        description: String(p.description ?? ''),
        link: String(p.link ?? ''),
      };
    }),
    experience: normalizeArrayItems(raw.experience, (x) => {
      if (!x || typeof x !== 'object') return null;
      return {
        id: cleanString(x.id) || generateId('exp'),
        organization: String(x.organization ?? ''),
        role: String(x.role ?? ''),
        startDate: String(x.startDate ?? ''),
        endDate: String(x.endDate ?? ''),
        description: String(x.description ?? ''),
      };
    }),
    certifications: normalizeArrayItems(raw.certifications, (c) => {
      if (!c || typeof c !== 'object') return null;
      return {
        id: cleanString(c.id) || generateId('cert'),
        title: String(c.title ?? ''),
        issuer: String(c.issuer ?? ''),
        year: String(c.year ?? ''),
        credentialId: String(c.credentialId ?? ''),
      };
    }),
    languages: normalizeArrayItems(raw.languages, (l) => {
      if (typeof l === 'string') {
        const name = l.trim();
        return name ? { id: generateId('lang'), name, proficiency: 'Fluent' } : null;
      }
      if (!l || typeof l !== 'object') return null;
      return {
        id: cleanString(l.id) || generateId('lang'),
        name: String(l.name ?? ''),
        proficiency: String(l.proficiency ?? 'Fluent'),
      };
    }),
    interests: normalizeArrayItems(raw.interests, (i) => {
      if (typeof i === 'string') return i.trim() || null;
      if (i && typeof i === 'object' && typeof i.name === 'string') return i.name.trim() || null;
      return null;
    }),
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
    lastExportedAt: raw.lastExportedAt || null,
  };

  return normalized;
}

export function validatePortfolio(portfolio) {
  const errors = [];
  const warnings = [];
  const fullName = cleanString(portfolio?.personal?.fullName);
  const email = cleanString(portfolio?.personal?.email);

  if (!fullName) {
    errors.push({ field: 'fullName', message: 'Full name is required.' });
  }
  if (!email) {
    errors.push({ field: 'email', message: 'Email address is required.' });
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.push({ field: 'email', message: 'Please enter a valid email address.' });
  }

  const hasEducation = Array.isArray(portfolio?.education) &&
    portfolio.education.some((e) => cleanString(e.institution) || cleanString(e.degree));
  if (!hasEducation) {
    warnings.push('Consider adding at least one education entry.');
  }

  if (!Array.isArray(portfolio?.skills) || portfolio.skills.length === 0) {
    warnings.push('Adding skills makes your portfolio stronger.');
  }

  if (!cleanString(portfolio?.personal?.summary)) {
    warnings.push('A short About / Summary helps introduce you quickly.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export async function createPortfolio(overrides = {}) {
  const templateId = overrides.templateId || getDefaultTemplate() || 'modern';
  const templateMeta = TEMPLATES.find((t) => t.id === templateId) || TEMPLATES[1];
  const portfolio = normalizePortfolio({
    ...createEmptyPortfolio(),
    templateId: templateMeta.id,
    accentColor: templateMeta.defaultAccent,
    ...overrides,
  });

  emitSaveStatus('saving', 'Creating portfolio…');
  try {
    await dbSavePortfolio(portfolio);
    setActivePortfolioId(portfolio.id);
    emitSaveStatus('saved', 'Created and saved locally');
    return portfolio;
  } catch (err) {
    emitSaveStatus('failed', err.message || 'Could not create portfolio');
    throw err;
  }
}

export async function savePortfolio(portfolio, { emitStatus = true, touchUpdatedAt = true } = {}) {
  const normalized = normalizePortfolio({
    ...portfolio,
    updatedAt: touchUpdatedAt ? new Date().toISOString() : portfolio.updatedAt,
  });

  if (emitStatus) emitSaveStatus('saving', 'Saving changes…');
  try {
    await dbSavePortfolio(normalized);
    if (emitStatus) emitSaveStatus('saved', 'All changes stored on this device');
    return normalized;
  } catch (err) {
    if (emitStatus) emitSaveStatus('failed', err.message || 'Could not save locally');
    throw err;
  }
}

export async function updatePortfolio(id, patch, options = {}) {
  const existing = await dbGetPortfolio(id);
  if (!existing) {
    throw new Error(`Portfolio not found: ${id}`);
  }
  const merged = {
    ...existing,
    ...patch,
    personal: patch.personal ? { ...existing.personal, ...patch.personal } : existing.personal,
    id: existing.id,
    createdAt: existing.createdAt,
  };
  return savePortfolio(merged, options);
}

export async function getPortfolio(id) {
  if (!id) return null;
  const record = await dbGetPortfolio(id);
  return record ? normalizePortfolio(record) : null;
}

export async function getOrPickActivePortfolio() {
  const activeId = getActivePortfolioId();
  if (activeId) {
    const found = await getPortfolio(activeId);
    if (found) return found;
  }
  const all = await listPortfolios({ sortBy: 'updatedAt' });
  if (all.length > 0) {
    setActivePortfolioId(all[0].id);
    return all[0];
  }
  return null;
}

export async function listPortfolios({ search = '', sortBy = 'updatedAt', templateFilter = '' } = {}) {
  const all = (await getAllPortfolios()).map(normalizePortfolio);
  const query = search.trim().toLowerCase();

  let filtered = all;
  if (templateFilter) {
    filtered = filtered.filter((p) => p.templateId === templateFilter);
  }
  if (query) {
    filtered = filtered.filter((p) => {
      const hay = [
        p.title,
        p.personal.fullName,
        p.personal.headline,
        p.personal.email,
        p.templateId,
        ...p.skills.map((s) => s.name),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(query);
    });
  }

  filtered.sort((a, b) => {
    if (sortBy === 'name') {
      return (a.personal.fullName || a.title).localeCompare(b.personal.fullName || b.title);
    }
    if (sortBy === 'templateId') {
      return a.templateId.localeCompare(b.templateId);
    }
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  });

  return filtered;
}

export async function duplicatePortfolio(id) {
  const original = await getPortfolio(id);
  if (!original) throw new Error('Portfolio not found.');

  const now = new Date().toISOString();
  const clone = normalizePortfolio({
    ...original,
    id: generateId('pf'),
    title: `${original.title} (Copy)`,
    photoAssetId: null,
    createdAt: now,
    updatedAt: now,
    lastExportedAt: null,
  });

  // Duplicate linked photo asset Blob if present
  if (original.photoAssetId) {
    const asset = await getAsset(original.photoAssetId);
    if (asset && asset.blob) {
      const newAssetId = generateId('img');
      await saveAsset({
        ...asset,
        id: newAssetId,
        portfolioId: clone.id,
        createdAt: now,
      });
      clone.photoAssetId = newAssetId;
    }
  }

  await dbSavePortfolio(clone);
  return clone;
}

export async function deletePortfolio(id) {
  await deletePortfolioAndAssets(id);
  if (getActivePortfolioId() === id) {
    const remaining = await listPortfolios({ sortBy: 'updatedAt' });
    setActivePortfolioId(remaining.length > 0 ? remaining[0].id : null);
  }
  return true;
}

export async function deleteAllData() {
  await clearAllStores();
  clearAllPrefs();
  return true;
}

/* ---------------- Photo Assets ---------------- */

export async function savePhotoBlob(portfolioId, blob, meta = {}) {
  if (!portfolioId) throw new Error('portfolioId is required to save a photo.');
  // Clean up previous photo assets for this portfolio so storage stays lean
  await deleteAssetsByPortfolio(portfolioId);

  const asset = {
    id: generateId('img'),
    portfolioId,
    kind: 'profile-photo',
    mimeType: meta.mimeType || blob.type || 'image/jpeg',
    filename: meta.filename || 'photo.jpg',
    size: blob.size || 0,
    blob,
    createdAt: new Date().toISOString(),
  };

  await saveAsset(asset);
  return asset;
}

export async function getPortfolioPhotoAsset(portfolio) {
  if (!portfolio) return null;
  if (portfolio.photoAssetId) {
    const byId = await getAsset(portfolio.photoAssetId);
    if (byId) return byId;
  }
  const list = await getAssetsByPortfolio(portfolio.id);
  return list.length > 0 ? list[0] : null;
}

export async function removePortfolioPhoto(portfolioId) {
  await deleteAssetsByPortfolio(portfolioId);
  return true;
}

export async function getAllPhotoAssets() {
  return getAllAssets();
}

export async function removeAssetById(assetId) {
  return deleteAsset(assetId);
}

/* ---------------- Backup Reminder ---------------- */

export async function getBackupReminderState(daysThreshold = BACKUP_REMINDER_DAYS) {
  const portfolios = await listPortfolios();
  if (portfolios.length === 0) {
    return { shouldRemind: false, reason: 'none', unbackedCount: 0, daysSinceLastBackup: 0 };
  }

  const dismissedAt = getPref(PREF_KEYS.REMINDER_DISMISSED_AT, null);
  if (dismissedAt) {
    const hoursSinceDismiss = (Date.now() - new Date(dismissedAt).getTime()) / (1000 * 60 * 60);
    if (hoursSinceDismiss < 24) {
      return { shouldRemind: false, reason: 'snoozed', unbackedCount: 0, daysSinceLastBackup: 0 };
    }
  }

  const lastBackupAt = getLastBackupAt();
  const unbacked = portfolios.filter((p) => {
    if (!p.lastExportedAt) return true;
    return new Date(p.updatedAt).getTime() > new Date(p.lastExportedAt).getTime();
  });

  if (!lastBackupAt) {
    return {
      shouldRemind: true,
      reason: 'never-backed-up',
      unbackedCount: portfolios.length,
      daysSinceLastBackup: null,
      message: `You have ${portfolios.length} portfolio${portfolios.length > 1 ? 's' : ''} saved only in this browser. Export a local ZIP backup to stay safe.`,
    };
  }

  const daysSince = Math.floor((Date.now() - new Date(lastBackupAt).getTime()) / (1000 * 60 * 60 * 24));
  if (daysSince >= daysThreshold) {
    return {
      shouldRemind: true,
      reason: 'stale',
      unbackedCount: unbacked.length,
      daysSinceLastBackup: daysSince,
      message: `Last backup was ${daysSince} day${daysSince !== 1 ? 's' : ''} ago. Save a fresh backup to your computer folder.`,
    };
  }

  if (unbacked.length > 0 && daysSince >= 1) {
    return {
      shouldRemind: true,
      reason: 'edited-since-backup',
      unbackedCount: unbacked.length,
      daysSinceLastBackup: daysSince,
      message: `${unbacked.length} portfolio${unbacked.length > 1 ? 's have' : ' has'} edits not yet backed up to your computer.`,
    };
  }

  return {
    shouldRemind: false,
    reason: 'up-to-date',
    unbackedCount: unbacked.length,
    daysSinceLastBackup: daysSince,
    message: '',
  };
}

export function dismissBackupReminder() {
  setPref(PREF_KEYS.REMINDER_DISMISSED_AT, new Date().toISOString());
}
