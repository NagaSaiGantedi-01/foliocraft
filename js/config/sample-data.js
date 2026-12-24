/**
 * Schema helpers and realistic sample student data.
 */

import { SCHEMA_VERSION } from './constants.js';

export function generateId(prefix = 'id') {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}

export function slugify(value, fallback = 'portfolio') {
  const cleaned = String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

export function createEmptyPortfolio(overrides = {}) {
  const now = new Date().toISOString();
  return {
    id: generateId('pf'),
    schemaVersion: SCHEMA_VERSION,
    title: 'Untitled Portfolio',
    templateId: 'modern',
    accentColor: '#4f46e5',
    imageMode: 'avatar', // 'photo' | 'avatar' | 'none'
    avatarId: 'avatar-1',
    photoAssetId: null,
    personal: {
      fullName: '',
      headline: '',
      email: '',
      phone: '',
      location: '',
      summary: '',
      website: '',
      github: '',
      linkedin: '',
    },
    education: [],
    skills: [],
    projects: [],
    experience: [],
    certifications: [],
    languages: [],
    interests: [],
    createdAt: now,
    updatedAt: now,
    lastExportedAt: null,
    ...overrides,
  };
}

export function createSamplePortfolio(overrides = {}) {
  const now = new Date().toISOString();
  return {
    id: generateId('pf'),
    schemaVersion: SCHEMA_VERSION,
    title: 'Aarav Sharma — CS Portfolio',
    templateId: 'modern',
    accentColor: '#4f46e5',
    imageMode: 'avatar',
    avatarId: 'avatar-5',
    photoAssetId: null,
    personal: {
      fullName: 'Aarav Sharma',
      headline: 'Final-Year Computer Science Undergraduate & Full-Stack Developer',
      email: 'aarav.sharma@example.edu',
      phone: '+91 98765 43210',
      location: 'Bengaluru, India',
      summary:
        'Curious and detail-oriented Computer Science student passionate about accessible web applications, distributed systems, and human-centered product design. Experienced in shipping academic and internship projects from initial wireframes to tested production releases.',
      website: 'https://aaravsharma.example.dev',
      github: 'https://github.com/aaravsharma-demo',
      linkedin: 'https://linkedin.com/in/aaravsharma-demo',
    },
    education: [
      {
        id: generateId('edu'),
        institution: 'National Institute of Technology, Surathkal',
        degree: 'B.Tech in Computer Science & Engineering',
        field: 'Computer Science',
        startYear: '2023',
        endYear: '2027',
        gpa: '9.12 / 10',
        highlights: 'Coursework: Data Structures, DBMS, Operating Systems, Computer Networks, Machine Learning. Secretary of the Web Dev Club.',
      },
      {
        id: generateId('edu'),
        institution: 'Delhi Public School, Indiranagar',
        degree: 'Higher Secondary (Class XII)',
        field: 'PCM with Computer Science',
        startYear: '2021',
        endYear: '2023',
        gpa: '96.4%',
        highlights: 'School Topper in Computer Science; National Science Olympiad finalist.',
      },
    ],
    skills: [
      { id: generateId('sk'), name: 'JavaScript (ES6+)', category: 'Technical' },
      { id: generateId('sk'), name: 'HTML5 & CSS3', category: 'Technical' },
      { id: generateId('sk'), name: 'Python', category: 'Technical' },
      { id: generateId('sk'), name: 'SQL & IndexedDB', category: 'Technical' },
      { id: generateId('sk'), name: 'React & Node.js', category: 'Technical' },
      { id: generateId('sk'), name: 'Git & GitHub', category: 'Tools' },
      { id: generateId('sk'), name: 'Figma', category: 'Tools' },
      { id: generateId('sk'), name: 'Problem Solving', category: 'Soft Skills' },
      { id: generateId('sk'), name: 'Team Leadership', category: 'Soft Skills' },
    ],
    projects: [
      {
        id: generateId('pr'),
        title: 'CampusPulse Event Planner',
        techStack: 'HTML, CSS, JavaScript, IndexedDB',
        role: 'Lead Developer',
        description:
          'Built an offline-first event scheduler and attendance tracker used by 6 student clubs to coordinate workshops and hackathons with zero server hosting costs.',
        link: 'https://github.com/aaravsharma-demo/campus-pulse',
      },
      {
        id: generateId('pr'),
        title: 'EcoRoute Transit Analyzer',
        techStack: 'Python, Leaflet, REST API',
        role: 'Data & Frontend Contributor',
        description:
          'Visualized carbon-footprint savings across campus shuttle and metro routes, helping students compare commute time against emissions.',
        link: 'https://github.com/aaravsharma-demo/ecoroute',
      },
      {
        id: generateId('pr'),
        title: 'AlgoLens Visualizer',
        techStack: 'JavaScript, SVG, CSS Grid',
        role: 'Solo Creator',
        description:
          'Interactive browser tool demonstrating sorting, pathfinding, and binary tree traversals step-by-step for first-year DSA study groups.',
        link: 'https://github.com/aaravsharma-demo/algolens',
      },
    ],
    experience: [
      {
        id: generateId('exp'),
        organization: 'BrightGrid Software Labs',
        role: 'Software Engineering Intern',
        startDate: 'May 2026',
        endDate: 'Jul 2026',
        description:
          'Reduced dashboard initial load time by 32% by optimizing state caching and lazy-loading chart components. Wrote 40+ automated unit tests and collaborated in weekly agile sprints.',
      },
      {
        id: generateId('exp'),
        organization: 'NITK Open Source Society',
        role: 'Frontend Mentor',
        startDate: 'Aug 2025',
        endDate: 'Present',
        description:
          'Guided 35+ sophomores through Git workflows, responsive CSS layouts, and accessibility best practices across two semester-long bootcamps.',
      },
    ],
    certifications: [
      {
        id: generateId('cert'),
        title: 'Responsive Web Design Certification',
        issuer: 'freeCodeCamp',
        year: '2025',
        credentialId: 'FCC-RWD-88412',
      },
      {
        id: generateId('cert'),
        title: 'SQL & Relational Databases Fundamentals',
        issuer: 'Coursera / University Partner',
        year: '2026',
        credentialId: 'CR-SQL-20419',
      },
    ],
    languages: [
      { id: generateId('lang'), name: 'English', proficiency: 'Fluent' },
      { id: generateId('lang'), name: 'Hindi', proficiency: 'Native / Bilingual' },
      { id: generateId('lang'), name: 'Kannada', proficiency: 'Intermediate' },
    ],
    interests: [
      'Open-Source Contribution',
      'UI Typography & Design Systems',
      'Badminton',
      'Tech Blogging',
      'Travel Photography',
    ],
    createdAt: now,
    updatedAt: now,
    lastExportedAt: null,
    ...overrides,
  };
}
