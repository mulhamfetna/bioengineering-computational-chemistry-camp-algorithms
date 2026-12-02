import { renderHome } from './views/home.js';
import { mountLab1 } from './labs/lab1_modelling.js';

const params = new URLSearchParams(window.location.search);
const embedView = params.get('embed');

const mainEl = document.getElementById('portal-main');
const topbarEl = document.getElementById('topbar');
const tabButtons = Array.from(document.querySelectorAll('.nav-tab'));

let currentCleanup = null;

function renderPlaceholder(name, subtitle) {
  return (container) => {
    container.innerHTML = `
      <section class="panel">
        <span class="badge badge-main">In Development</span>
        <h2 style="margin:0.65rem 0 0.35rem;">${name}</h2>
        <p style="color:var(--text-muted);">${subtitle}</p>
      </section>
    `;
  };
}

const views = {
  home: (c) => renderHome(c, navigate),
  lab1: mountLab1,
  lab2: renderPlaceholder('Lab 2: Ligand Docking & Co-Folding', 'Built during Walkthrough Block 1.2 (AutoDock Vina vs. Boltz-2 + Nanoparticle Trap).'),
  lab3: renderPlaceholder('Lab 3: Protein–Protein Docking', 'Built during Walkthrough Block 1.3 (HADDOCK vs. ClusPro).'),
  lab4: renderPlaceholder('Lab 4: MD Forces, PBC & Integrators', 'Built during Walkthrough Block 2.1–2.2 (PBC, PME, Minimization, Leap-frog, LINCS).'),
  lab5: renderPlaceholder('Lab 5: Ensembles, Analysis & Enhanced Sampling', 'Built during Walkthrough Block 2.3–2.4 (Thermostats, Barostats, RMSD/RMSF/PCA, Block Averaging).'),
};

export function navigate(viewKey) {
  const key = views[viewKey] ? viewKey : 'home';
  if (typeof currentCleanup === 'function') {
    currentCleanup();
    currentCleanup = null;
  }
  tabButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === key);
  });
  if (!embedView) {
    window.location.hash = key === 'home' ? '' : key;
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
  topbarEl.style.display = 'none';
  mainEl.style.padding = '0.6rem';
  navigate(embedView);
} else {
  const initialHash = window.location.hash.replace('#', '');
  navigate(views[initialHash] ? initialHash : 'home');
}
