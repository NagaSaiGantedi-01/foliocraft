/**
 * Welcome Page Controller (index.html)
 */

import { PREF_KEYS } from '../config/constants.js';
import { applySavedTheme, setPref } from '../storage/prefs-store.js';
import { listPortfolios } from '../services/portfolio-service.js';

async function init() {
  applySavedTheme();

  const startBtn = document.getElementById('welcome-start-btn');
  startBtn.addEventListener('click', () => {
    setPref(PREF_KEYS.WELCOME_SEEN, 'true');
  });

  try {
    const portfolios = await listPortfolios();
    if (portfolios.length > 0) {
      const returningBtn = document.getElementById('welcome-returning-btn');
      const note = document.getElementById('welcome-saved-note');
      returningBtn.hidden = false;
      note.hidden = false;
      note.textContent = `${portfolios.length} saved portfolio${portfolios.length > 1 ? 's' : ''} found locally in this browser.`;
    }
  } catch {
    // IndexedDB may be unavailable in rare restricted contexts
  }
}

init();
