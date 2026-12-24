/**
 * Home Page Controller (home.html)
 */

import { createSamplePortfolio } from '../config/sample-data.js';
import { mountBackupReminder, mountFooter, mountNavbar } from '../components/navbar.js';
import { initToastListener } from '../components/toast.js';
import { createPortfolio, listPortfolios } from '../services/portfolio-service.js';
import { emitActivity } from '../services/status-service.js';

async function init() {
  mountNavbar('home');
  mountFooter();
  initToastListener();
  await mountBackupReminder('home-reminder-root');

  const countEl = document.getElementById('home-stat-count');
  const recentLabel = document.getElementById('home-recent-label');
  const continueBtn = document.getElementById('home-continue-btn');

  try {
    const all = await listPortfolios({ sortBy: 'updatedAt' });
    countEl.textContent = String(all.length);
    if (all.length > 0) {
      const latest = all[0];
      recentLabel.textContent = `Latest: "${latest.title}" (${latest.personal.fullName || 'Draft'}).`;
      continueBtn.href = `builder.html?id=${encodeURIComponent(latest.id)}`;
      continueBtn.textContent = 'Continue Editing';
    }
  } catch (err) {
    emitActivity({ level: 'error', title: 'Storage Error', message: err.message });
  }

  document.getElementById('home-create-btn').addEventListener('click', async () => {
    const pf = await createPortfolio({ title: 'Untitled Portfolio' });
    window.location.href = `builder.html?id=${encodeURIComponent(pf.id)}`;
  });

  document.getElementById('home-sample-btn').addEventListener('click', async () => {
    const sample = await createPortfolio(createSamplePortfolio());
    window.location.href = `preview.html?id=${encodeURIComponent(sample.id)}`;
  });
}

init();
