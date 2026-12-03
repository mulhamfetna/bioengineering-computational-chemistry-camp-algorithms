import { getThemePalette } from '../theme.js';

const SCENARIOS = [
  {
    prompt:
      'Case A: AlphaFold2 predicts pLDDT > 92 across both domains, but the off-diagonal PAE block between CORE and LID is 16–20 Å. Your ligand binds inside the cleft between those two domains.',
    options: [
      { label: 'Dock blindly into the single AF2 structure because pLDDT > 90', ok: false },
      { label: 'Treat inter-domain orientation as uncertain—check holo templates or sample conformations', ok: true },
      { label: 'Run longer SWISS-MODEL force-field minimization to swing the domain', ok: false },
    ],
    explain:
      'Correct! High pLDDT only guarantees each domain is folded well internally. High off-diagonal PAE warns that relative domain orientation is uncertain—short minimization cannot swing whole domains.',
  },
  {
    prompt:
      'Case B: SWISS-MODEL finds a 100% identical apo template (4AKE) with high QMEANDisCo. You want to dock a tight transition-state inhibitor that closes the protein around the pocket.',
    options: [
      { label: 'SWISS-MODEL guarantees the ligand-bound conformation automatically', ok: false },
      { label: 'Check for a holo/closed template (like 1AKE) or co-fold with Boltz-2 / flexible refinement', ok: true },
      { label: 'Increase Vina exhaustiveness to 100 so Vina folds the LID domain shut', ok: false },
    ],
    explain:
      'Spot on! SWISS-MODEL copies the template conformation literally, and standard Vina treats the backbone as rigid. Picking a holo template (or co-folding) solves template-state bias.',
  },
  {
    prompt:
      'Case C: Sequence identity to the best PDB hit is only 22%. BLAST missed it; HHblits found it, but the target–template alignment has an uncertain gap right inside the binding loop.',
    options: [
      { label: 'Fix or audit the alignment first (and cross-check with AlphaFold2)—most homology errors start here', ok: true },
      { label: 'Skip checking alignment; energy minimization will shift residues back into register', ok: false },
      { label: 'Trust QMEANDisCo blindly regardless of sequence register shifts', ok: false },
    ],
    explain:
      'Exactly! A shifted alignment puts wrong amino acids at every 3D position—refinement fixes local bond geometry, not sequence-register errors.',
  },
];

function plddtColor(score) {
  if (score >= 90) return '#0053d6';
  if (score >= 70) return '#65cbf3';
  if (score >= 50) return '#ffdb13';
  return '#ff7d45';
}

function paeColor(err) {
  // 0 A -> emerald/teal, 10 A -> amber, 20+ A -> rose/crimson
  if (err <= 4) return '#10b981';
  if (err <= 9) return '#5eead4';
  if (err <= 14) return '#f59e0b';
  return '#f43f5e';
}

function domainOfRes(r) {
  if (r >= 30 && r <= 67) return 'NMP';
  if (r >= 118 && r <= 160) return 'LID';
  return 'CORE';
}

export function mountLab1(container) {
  let destroyed = false;
  let data = null;
  let viewer = null;
  let mode = 'overlay'; // overlay | swiss | af_plddt | af_pae
  let swissState = 'open'; // open | closed
  let alignmentShiftBug = false;
  let domainFilter = 'ALL'; // ALL | CORE | NMP | LID
  let selectedBlock = 10; // ~CORE block ~42
  let scenarioIdx = 0;
  let score = 0;
  let answered = [false, false, false];

  container.innerHTML = `
    <div class="grid-2">
      <aside class="panel">
        <span class="badge badge-main">Module 1 · Lab 1</span>
        <h2 style="margin:0.55rem 0 0.35rem; font-size:1.25rem;">Protein Modelling Detective</h2>
        <p style="color:var(--text-muted); font-size:0.84rem; margin-top:0;">
          Real crystal case: <strong>E. coli Adenylate Kinase</strong> (<code>4AKE</code> open vs. <code>1AKE</code> closed).
          Same 214 amino acids, completely different binding pocket!
        </p>

        <div class="control-group">
          <label>View Mode</label>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.4rem;">
            <button class="btn btn-primary" data-mode="overlay">Open vs. Closed</button>
            <button class="btn btn-secondary" data-mode="swiss">SWISS-MODEL Bias</button>
            <button class="btn btn-secondary" data-mode="af_plddt">AF2: pLDDT View</button>
            <button class="btn btn-secondary" data-mode="af_pae">AF2: PAE Matrix</button>
          </div>
        </div>

        <div id="swiss-controls" style="display:none; padding:0.75rem; background:var(--bg-card); border-radius:8px; margin-bottom:0.9rem;">
          <div style="font-size:0.8rem; font-weight:700; margin-bottom:0.45rem;">SWISS-MODEL Template Choice</div>
          <div style="display:flex; gap:0.4rem; margin-bottom:0.6rem;">
            <button class="btn btn-primary" style="flex:1; font-size:0.78rem;" data-swiss="open">Apo Template (4AKE)</button>
            <button class="btn btn-secondary" style="flex:1; font-size:0.78rem;" data-swiss="closed">Holo Template (1AKE)</button>
          </div>
          <label style="display:flex; align-items:center; gap:0.5rem; font-size:0.8rem; cursor:pointer;">
            <input type="checkbox" id="toggle-shift-bug" />
            Simulate 3-residue alignment shift bug in LID pocket
          </label>
        </div>

        <div class="control-group">
          <label>Highlight Domain</label>
          <div style="display:flex; flex-wrap:wrap; gap:0.35rem;">
            <button class="btn btn-primary" style="font-size:0.76rem; padding:0.35rem 0.6rem;" data-dom="ALL">All</button>
            <button class="btn btn-secondary" style="font-size:0.76rem; padding:0.35rem 0.6rem;" data-dom="CORE">CORE (1.55 Å)</button>
            <button class="btn btn-secondary" style="font-size:0.76rem; padding:0.35rem 0.6rem;" data-dom="NMP">NMP (9.5 Å)</button>
            <button class="btn btn-secondary" style="font-size:0.76rem; padding:0.35rem 0.6rem;" data-dom="LID">LID (13.6 Å)</button>
          </div>
        </div>

        <div id="pae-box" style="display:none; margin-bottom:0.9rem;">
          <div style="display:flex; justify-content:space-between; font-size:0.78rem; margin-bottom:0.35rem;">
            <span><strong>Interactive PAE Heatmap</strong> (click a row/domain)</span>
            <span id="pae-ref-label" style="color:var(--main-teal-text);">Ref: CORE</span>
          </div>
          <canvas id="pae-canvas" width="270" height="270" style="width:100%; max-width:270px; border-radius:8px; border:1px solid var(--border-subtle); cursor:crosshair; display:block;"></canvas>
          <div style="font-size:0.71rem; color:var(--text-muted); margin-top:0.28rem;">
            <span style="color:var(--ok-emerald); font-weight:700;">■ &lt;4 Å</span> ·
            <span style="color:var(--warn-amber); font-weight:700;">■ 10–14 Å</span> ·
            <span style="color:var(--danger-rose); font-weight:700;">■ &gt;15 Å</span> (illustrative PAE)
          </div>
        </div>

        <div style="border-top:1px solid var(--border-subtle); padding-top:0.6rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.35rem;">
            <span style="font-size:0.8rem; font-weight:700;">Detective Challenge</span>
            <span id="quiz-score" class="badge badge-main">Score: 0 / 3</span>
          </div>
          <p id="quiz-prompt" style="font-size:0.76rem; color:var(--text-primary); margin:0.2rem 0 0.45rem;"></p>
          <div id="quiz-options" style="display:flex; flex-direction:column; gap:0.3rem;"></div>
          <p id="quiz-feedback" style="font-size:0.74rem; margin:0.4rem 0 0; min-height:1.5em;"></p>
          <div style="display:flex; justify-content:space-between; margin-top:0.35rem;">
            <button class="btn btn-secondary" id="quiz-prev" style="font-size:0.72rem; padding:0.28rem 0.6rem;">Prev</button>
            <button class="btn btn-secondary" id="quiz-next" style="font-size:0.72rem; padding:0.28rem 0.6rem;">Next</button>
          </div>
        </div>
      </aside>

      <section class="stage-col">
        <div id="lab1-viewport" class="viewport-3d">
          <div style="padding:1.5rem; color:var(--text-muted);">Loading 3D structures (4AKE &amp; 1AKE)...</div>
        </div>

        <div class="metric-grid" id="lab1-metrics">
          <div class="metric-box">
            <div class="metric-label">Global Cα RMSD</div>
            <div class="metric-value" id="m-global">—</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">CORE-only RMSD</div>
            <div class="metric-value" id="m-core" style="color:var(--ok-emerald);">—</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">Max LID Shift</div>
            <div class="metric-value" id="m-max" style="color:var(--warn-amber);">—</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">Current Diagnostic</div>
            <div class="metric-value" id="m-diag" style="font-size:0.88rem;">Open vs. Closed</div>
          </div>
        </div>

        <div id="lab1-explain" class="panel" style="font-size:0.85rem; color:var(--text-muted);"></div>
      </section>
    </div>
  `;

  function updateQuiz() {
    const sc = SCENARIOS[scenarioIdx];
    container.querySelector('#quiz-score').textContent = `Score: ${score} / ${SCENARIOS.length}`;
    container.querySelector('#quiz-prompt').textContent = sc.prompt;
    const optsEl = container.querySelector('#quiz-options');
    const fbEl = container.querySelector('#quiz-feedback');
    fbEl.textContent = '';
    optsEl.innerHTML = '';
    sc.options.forEach((opt) => {
      const btn = document.createElement('button');
      btn.className = 'btn btn-secondary';
      btn.style.cssText = 'text-align:left; justify-content:flex-start; font-size:0.73rem; padding:0.34rem 0.55rem; white-space:normal; line-height:1.3;';
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        if (opt.ok) {
          if (!answered[scenarioIdx]) {
            answered[scenarioIdx] = true;
            score += 1;
          }
          btn.style.borderColor = 'var(--ok-emerald)';
          btn.style.background = 'rgba(16,185,129,0.16)';
          fbEl.style.color = 'var(--ok-emerald)';
          fbEl.textContent = sc.explain;
          container.querySelector('#quiz-score').textContent = `Score: ${score} / ${SCENARIOS.length}`;
        } else {
          btn.style.borderColor = 'var(--danger-rose)';
          btn.style.background = 'rgba(244,63,94,0.14)';
          fbEl.style.color = 'var(--danger-rose)';
          fbEl.textContent = 'Not quite—check which quantity that tool optimizes and try another option.';
        }
      });
      optsEl.appendChild(btn);
    });
  }

  function drawPaeCanvas() {
    if (!data) return;
    const canvas = container.querySelector('#pae-canvas');
    const ctx = canvas.getContext('2d');
    const blocks = data.illustrative_pae_blocks;
    const m = blocks.length;
    const cell = canvas.width / m;
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < m; j++) {
        ctx.fillStyle = paeColor(blocks[i][j]);
        ctx.fillRect(j * cell, i * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
    // Highlight active reference row
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, selectedBlock * cell, canvas.width, cell);

    const refRes = data.res_ids[Math.min(selectedBlock * 4, data.res_ids.length - 1)];
    const refDom = domainOfRes(refRes);
    container.querySelector('#pae-ref-label').textContent = `Ref: Res ${refRes} (${refDom})`;
  }

  function render3D() {
    if (!viewer || !data || destroyed) return;
    viewer.removeAllModels();

    const styleWithDomainOpacity = (colorFn) => ({
      cartoon: {
        colorfunc: (atom) => colorFn(atom),
        opacity: 1.0,
      },
    });

    const dimIfFiltered = (resi, baseColor) => {
      if (domainFilter === 'ALL') return baseColor;
      const dimCol = getThemePalette().dark ? '#273449' : '#cbd5e1';
      return domainOfRes(resi) === domainFilter ? baseColor : dimCol;
    };

    const diagEl = container.querySelector('#m-diag');
    const explainEl = container.querySelector('#lab1-explain');

    if (mode === 'overlay') {
      const mOpen = viewer.addModel(data.pdb_open, 'pdb');
      const mClosed = viewer.addModel(data.pdb_closed_aligned, 'pdb');
      mOpen.setStyle({}, styleWithDomainOpacity((a) => dimIfFiltered(a.resi, '#14b8a6')));
      mClosed.setStyle({}, styleWithDomainOpacity((a) => dimIfFiltered(a.resi, '#f59e0b')));
      diagEl.textContent = 'Teal = 4AKE Open · Amber = 1AKE Closed';
      explainEl.innerHTML =
        '<strong>Why models disagree before docking starts:</strong> Both structures are 100% identical sequence and locally well-folded (CORE aligns to <code>1.55 Å</code>), yet the LID domain swings by up to <code>23.95 Å</code> (Res 149).';
    } else if (mode === 'swiss') {
      const pdbText = swissState === 'open' ? data.pdb_open : data.pdb_closed_aligned;
      const mSwiss = viewer.addModel(pdbText, 'pdb');
      mSwiss.setStyle(
        {},
        styleWithDomainOpacity((a) => {
          if (alignmentShiftBug && a.resi >= 122 && a.resi <= 152) return '#f43f5e';
          const base = swissState === 'open' ? '#14b8a6' : '#f59e0b';
          return dimIfFiltered(a.resi, base);
        })
      );
      diagEl.textContent = alignmentShiftBug
        ? 'SWISS-MODEL + 3-res Alignment Bug!'
        : `SWISS-MODEL (${swissState === 'open' ? '4AKE Open' : '1AKE Closed'})`;
      explainEl.innerHTML = alignmentShiftBug
        ? '<strong style="color:var(--danger-rose);">Alignment Error Trap:</strong> Target–template misalignment shifts residues out of register in the LID pocket (red). Force-field refinement only cleans geometry—it cannot fix a shifted alignment.'
        : '<strong>Template Inheritance:</strong> SWISS-MODEL copies the template backbone directly via ProMod3. Picking an apo vs. holo template locks your pocket open or closed.';
    } else if (mode === 'af_plddt') {
      const mAf = viewer.addModel(data.pdb_open, 'pdb');
      mAf.setStyle(
        {},
        styleWithDomainOpacity((a) => {
          const idx = Math.max(0, Math.min(data.illustrative_plddt.length - 1, a.resi - 1));
          return dimIfFiltered(a.resi, plddtColor(data.illustrative_plddt[idx]));
        })
      );
      diagEl.textContent = 'AF2 pLDDT (Blue > 90 everywhere!)';
      explainEl.innerHTML =
        '<strong>The pLDDT Illusion:</strong> Notice nearly the whole protein is dark blue (<code>pLDDT &gt; 90</code>), with only tiny cyan dips at domain hinges. Looking at pLDDT alone makes students falsely assume the entire pocket geometry is rigid.';
    } else if (mode === 'af_pae') {
      const mAf = viewer.addModel(data.pdb_open, 'pdb');
      const paeRow = data.illustrative_pae_blocks[selectedBlock];
      mAf.setStyle(
        {},
        styleWithDomainOpacity((a) => {
          const b = Math.max(0, Math.min(paeRow.length - 1, Math.floor((a.resi - 1) / 4)));
          return paeColor(paeRow[b]);
        })
      );
      drawPaeCanvas();
      const refRes = data.res_ids[Math.min(selectedBlock * 4, data.res_ids.length - 1)];
      diagEl.textContent = `PAE relative to Res ${refRes} (${domainOfRes(refRes)})`;
      explainEl.innerHTML =
        '<strong>Why PAE Beats pLDDT for Docking:</strong> Click different squares in the 2D PAE matrix. Relative to CORE (green), the mobile NMP &amp; LID domains flash amber/red (high PAE), warning that inter-domain cleft positioning is uncertain.';
    }

    viewer.zoomTo();
    viewer.render();
  }

  function syncButtons() {
    container.querySelectorAll('[data-mode]').forEach((b) => {
      const active = b.dataset.mode === mode;
      b.className = `btn ${active ? 'btn-primary' : 'btn-secondary'}`;
    });
    container.querySelectorAll('[data-swiss]').forEach((b) => {
      const active = b.dataset.swiss === swissState;
      b.className = `btn ${active ? 'btn-primary' : 'btn-secondary'}`;
    });
    container.querySelectorAll('[data-dom]').forEach((b) => {
      const active = b.dataset.dom === domainFilter;
      b.className = `btn ${active ? 'btn-primary' : 'btn-secondary'}`;
    });
    container.querySelector('#swiss-controls').style.display = mode === 'swiss' ? 'block' : 'none';
    container.querySelector('#pae-box').style.display = mode === 'af_pae' ? 'block' : 'none';
  }

  container.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = btn.dataset.mode;
      syncButtons();
      render3D();
    });
  });

  container.querySelectorAll('[data-swiss]').forEach((btn) => {
    btn.addEventListener('click', () => {
      swissState = btn.dataset.swiss;
      syncButtons();
      render3D();
    });
  });

  container.querySelector('#toggle-shift-bug').addEventListener('change', (e) => {
    alignmentShiftBug = e.target.checked;
    render3D();
  });

  container.querySelectorAll('[data-dom]').forEach((btn) => {
    btn.addEventListener('click', () => {
      domainFilter = btn.dataset.dom;
      syncButtons();
      render3D();
    });
  });

  container.querySelector('#pae-canvas').addEventListener('click', (e) => {
    if (!data) return;
    const rect = e.target.getBoundingClientRect();
    const yFrac = Math.max(0, Math.min(0.999, (e.clientY - rect.top) / rect.height));
    selectedBlock = Math.floor(yFrac * data.illustrative_pae_blocks.length);
    render3D();
  });

  container.querySelector('#quiz-prev').addEventListener('click', () => {
    scenarioIdx = (scenarioIdx - 1 + SCENARIOS.length) % SCENARIOS.length;
    updateQuiz();
  });

  container.querySelector('#quiz-next').addEventListener('click', () => {
    scenarioIdx = (scenarioIdx + 1) % SCENARIOS.length;
    updateQuiz();
  });

  updateQuiz();
  syncButtons();

  fetch('./data/case1_adk.json')
    .then((r) => r.json())
    .then((json) => {
      if (destroyed) return;
      data = json;
      container.querySelector('#m-global').textContent = `${data.meta.global_ca_rmsd} Å`;
      container.querySelector('#m-core').textContent = `${data.meta.core_ca_rmsd} Å`;
      container.querySelector('#m-max').textContent = `${data.meta.max_shift} Å`;

      const vp = container.querySelector('#lab1-viewport');
      vp.innerHTML = '';
      viewer = window.$3Dmol.createViewer(vp, { backgroundColor: getThemePalette().bg3d });
      render3D();
    })
    .catch((err) => {
      container.querySelector('#lab1-viewport').innerHTML = `<div style="padding:1.5rem; color:var(--danger-rose);">Failed to load Case 1 data: ${err.message}</div>`;
    });

  const onTheme = () => {
    if (viewer) {
      viewer.setBackgroundColor(getThemePalette().bg3d);
      render3D();
    }
  };
  window.addEventListener('bioex-theme-change', onTheme);

  return () => {
    destroyed = true;
    window.removeEventListener('bioex-theme-change', onTheme);
    viewer = null;
  };
}
