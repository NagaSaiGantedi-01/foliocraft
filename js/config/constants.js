/**
 * Application constants and static catalogs.
 * Zero external URLs or network dependencies.
 */

export const APP_NAME = 'FolioCraft';
export const APP_TAGLINE = 'Privacy-First Student Portfolio Generator';
export const APP_VERSION = '1.0.0';
export const SCHEMA_VERSION = 1;

export const DB_NAME = 'StudentPortfolioDB';
export const DB_VERSION = 1;

export const STORES = Object.freeze({
  PORTFOLIOS: 'portfolios',
  ASSETS: 'assets',
  BACKUPS: 'backups',
  HANDLES: 'handles',
});

export const HANDLE_KEYS = Object.freeze({
  BACKUP_DIR: 'backup_directory',
});

export const PREF_KEYS = Object.freeze({
  UI_THEME: 'spg_ui_theme',
  ACTIVE_PORTFOLIO_ID: 'spg_active_portfolio_id',
  DEFAULT_TEMPLATE: 'spg_default_template',
  WELCOME_SEEN: 'spg_welcome_seen',
  SYNC_TO_FOLDER: 'spg_sync_to_folder',
  LAST_BACKUP_AT: 'spg_last_backup_at',
  REMINDER_DISMISSED_AT: 'spg_reminder_dismissed_at',
});

export const AUTO_SAVE_DEBOUNCE_MS = 450;
export const BACKUP_REMINDER_DAYS = 7;
export const MAX_PHOTO_DIMENSION = 600;
export const PHOTO_QUALITY = 0.85;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB input limit before resize

export const ACCENT_PRESETS = Object.freeze([
  { id: 'indigo', name: 'Indigo', value: '#4f46e5', dark: '#3730a3', soft: '#eef2ff' },
  { id: 'ocean', name: 'Ocean Blue', value: '#0284c7', dark: '#0369a1', soft: '#e0f2fe' },
  { id: 'teal', name: 'Teal', value: '#0d9488', dark: '#0f766e', soft: '#ccfbf1' },
  { id: 'emerald', name: 'Emerald', value: '#059669', dark: '#047857', soft: '#d1fae5' },
  { id: 'slate', name: 'Slate', value: '#334155', dark: '#1e293b', soft: '#f1f5f9' },
  { id: 'crimson', name: 'Burgundy', value: '#be123c', dark: '#9f1239', soft: '#ffe4e6' },
]);

export const TEMPLATES = Object.freeze([
  {
    id: 'minimal',
    name: 'Minimal Classic',
    tagline: 'Clean single-column layout',
    description: 'ATS-friendly typography, balanced whitespace, and crisp horizontal dividers ideal for internships and campus placements.',
    tags: ['ATS-Friendly', 'Single-Column', 'Classic'],
    stylesheet: 'css/templates/minimal.css',
    defaultAccent: '#1e293b',
    previewStyle: 'minimal',
  },
  {
    id: 'modern',
    name: 'Modern Sidebar',
    tagline: 'Two-column accent layout',
    description: 'Striking left sidebar highlighting your photo, contact details, skills, and languages beside your experience and projects.',
    tags: ['Two-Column', 'Popular', 'Modern'],
    stylesheet: 'css/templates/modern.css',
    defaultAccent: '#4f46e5',
    previewStyle: 'modern',
  },
  {
    id: 'creative',
    name: 'Creative Bold',
    tagline: 'Vibrant hero header & cards',
    description: 'Eye-catching banner header with soft card blocks that showcase projects, achievements, and personal interests with flair.',
    tags: ['Card Grid', 'Expressive', 'Design'],
    stylesheet: 'css/templates/creative.css',
    defaultAccent: '#0d9488',
    previewStyle: 'creative',
  },
  {
    id: 'executive',
    name: 'Executive Slate',
    tagline: 'Formal dark-header resume',
    description: 'Authoritative charcoal header, structured timeline markers, and crisp metric callouts tailored for management and finance roles.',
    tags: ['Formal', 'Timeline', 'Leadership'],
    stylesheet: 'css/templates/executive.css',
    defaultAccent: '#334155',
    previewStyle: 'executive',
  },
  {
    id: 'academic',
    name: 'Academic Serif',
    tagline: 'Scholarly CV layout',
    description: 'Refined serif headings, education-first hierarchy, and dedicated spacing for certifications, research, and languages.',
    tags: ['Scholarly', 'Serif', 'Education-First'],
    stylesheet: 'css/templates/academic.css',
    defaultAccent: '#be123c',
    previewStyle: 'academic',
  },
  {
    id: 'tech',
    name: 'Tech Grid',
    tagline: 'Engineering project showcase',
    description: 'Structured developer aesthetic with monospace accents, skill chips, and two-column project highlights with live/repo links.',
    tags: ['Engineering', 'Projects', 'Tech'],
    stylesheet: 'css/templates/tech.css',
    defaultAccent: '#0284c7',
    previewStyle: 'tech',
  },
]);

export const AVATARS = Object.freeze([
  { id: 'avatar-1', label: 'Classic Blue', path: 'assets/avatars/avatar-1.svg' },
  { id: 'avatar-2', label: 'Coral Studio', path: 'assets/avatars/avatar-2.svg' },
  { id: 'avatar-3', label: 'Emerald Tech', path: 'assets/avatars/avatar-3.svg' },
  { id: 'avatar-4', label: 'Amber Warm', path: 'assets/avatars/avatar-4.svg' },
  { id: 'avatar-5', label: 'Indigo Minimal', path: 'assets/avatars/avatar-5.svg' },
  { id: 'avatar-6', label: 'Teal Scholar', path: 'assets/avatars/avatar-6.svg' },
  { id: 'avatar-7', label: 'Rose Creative', path: 'assets/avatars/avatar-7.svg' },
  { id: 'avatar-8', label: 'Slate Pro', path: 'assets/avatars/avatar-8.svg' },
]);

export const PROFICIENCY_LEVELS = Object.freeze([
  'Native / Bilingual',
  'Fluent',
  'Professional Working',
  'Intermediate',
  'Basic',
]);

export const BACKUP_FORMAT_ID = 'student-portfolio-generator-backup';
