import { renderHome } from './views/home.js';
import { mountLab1 } from './labs/lab1_modelling.js';
import { mountLab2 } from './labs/lab2_docking.js';
import { mountLab3 } from './labs/lab3_ppdocking.js';
import { mountLab4 } from './labs/lab4_md_engine.js';
import { mountLab5 } from './labs/lab5_ensembles_analysis.js';
import { initThemeToggle } from './theme.js';

initThemeToggle();

const params = new URLSearchParams(window.location.search);
const embedView = params.get('embed');

const mainEl = document.getElementById('portal-main');
const topbarEl = document.getElementById('topbar');
const tabButtons = Array.from(document.querySelectorAll('.nav-tab'));

let currentCleanup = null;
let currentView = null;

const views = {
  home: (c) => renderHome(c, navigate),
  lab1: mountLab1,
  lab2: mountLab2,
  lab3: mountLab3,
  lab4: mountLab4,
  lab5: mountLab5,
};

export function navigate(viewKey, pushHash = true) {
  const key = views[viewKey] ? viewKey : 'home';
  if (key === currentView) return;
  currentView = key;
  if (typeof currentCleanup === 'function') {
    currentCleanup();
    currentCleanup = null;
  }
  tabButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === key);
  });
  if (!embedView && pushHash) {
    const targetHash = key === 'home' ? '' : `#${key}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }
  const cleanup = views[key](mainEl);
  if (typeof cleanup === 'function') {
    currentCleanup = cleanup;
  }
}

tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => navigate(btn.dataset.view));
});

if (embedView && views[embedView]) {
  document.body.classList.add('embed-mode');
  topbarEl.style.display = 'none';
  navigate(embedView, false);

  // Forward slide arrow navigation out of interactive lab iframes to parent Reveal.js
  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') {
      window.parent?.postMessage({ type: 'bioex-slide-nav', dir: 'next' }, '*');
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      window.parent?.postMessage({ type: 'bioex-slide-nav', dir: 'prev' }, '*');
    }
  });
} else {
  const syncFromHash = () => {
    const h = window.location.hash.replace('#', '');
    navigate(views[h] ? h : 'home', false);
  };
  window.addEventListener('hashchange', syncFromHash);
  syncFromHash();
}
