import { getThemePalette } from '../theme.js';

const SCENARIOS = [
  {
    prompt:
      'Scenario 1: You run NPT production directly after energy minimization using Parrinello–Rahman + Berendsen thermostat, and the simulation crashes (or GROMACS rejects Berendsen). Why?',
    options: [
      { label: 'Parrinello–Rahman is unstable on unequilibrated boxes and Berendsen kills canonical temperature fluctuations', ok: true },
      { label: 'You forgot to turn off Periodic Boundary Conditions (PBC)', ok: false },
      { label: 'PME cannot run with NPT barostats', ok: false },
    ],
    explain:
      'Correct! Warm up smoothly first, use V-rescale for canonical temperature fluctuations, and C-rescale (or equilibrated Parrinello–Rahman) for pressure.',
  },
  {
    prompt:
      'Scenario 2: Across 50,000 correlated trajectory frames, naive standard error (σ/√50000) reports ±0.0002 nm uncertainty on RMSD. Why is that misleading?',
    options: [
      { label: 'RMSD ignores hydrogen atoms', ok: false },
      { label: 'Adjacent MD frames are strongly autocorrelated—Block Averaging is needed to let error plateau at the true uncertainty', ok: true },
      { label: 'Because PCA was not run first', ok: false },
    ],
    explain:
      'Spot on! Treating correlated frames as independent samples massively underestimates error bars. Block Averaging reveals both true uncertainty and whether the trajectory is long enough.',
  },
  {
    prompt:
      'Scenario 3 (Further Reading): Standard 300 K MD remains stuck in one basin for 100 ns, missing a slow binding barrier. Which tool gives a clean free-energy profile (PMF) along a path?',
    options: [
      { label: 'Switch thermostat from V-rescale to Berendsen', ok: false },
      { label: 'Umbrella Sampling + WHAM (or Metadynamics to fill wells with Gaussian hills)', ok: true },
      { label: 'Run Steepest Descent energy minimization again', ok: false },
    ],
    explain:
      'Exactly! Umbrella Sampling + WHAM samples windows along a reaction coordinate and unbiases them into an equilibrium free-energy profile; Metadynamics pushes trajectories out of trapped wells.',
  },
];

function rmsfColor(val, minV, maxV) {
  const t = Math.max(0, Math.min(1, (val - minV) / Math.max(1e-5, maxV - minV)));
  if (t < 0.35) return '#38bdf8';
  if (t < 0.7) return '#f59e0b';
  return '#f43f5e';
}

export function mountLab5(container) {
  let destroyed = false;
  let data4 = null;
  let data2 = null;
  let frames = [];
  let viewer = null;
  let frameIdx = 0;
  let playing = true;
  let playTimer = null;

  let activeTab = 'thermostat'; // thermostat | analysis | block | meta
  let analysisKind = 'rmsf'; // rmsd | rmsf | pca
  let datasetKey = '1l2y'; // 1l2y | 3ptb
  let unalignedTrap = false;
  let blockSize = 5;

  // Metadynamics 1D sandbox state
  let metaMode = 'std'; // std | meta
  let metaPos = -1.15;
  let metaVel = 0.0;
  let metaHills = [];
  let metaStep = 0;
  let metaTimer = null;

  let scenarioIdx = 0;
  let score = 0;
  let answered = [false, false, false];

  container.innerHTML = `
    <div class="grid-2">
      <aside class="panel">
        <span class="badge badge-main">Module 2 · Lab 5</span>
        <h2 style="margin:0.55rem 0 0.35rem; font-size:1.22rem;">Ensembles &amp; Trajectory Analysis</h2>
        <p style="color:var(--text-muted); font-size:0.83rem; margin-top:0;">
          Explore real <strong>GROMACS 2025.4</strong> runs on <strong>Trp-cage (1L2Y)</strong> &amp; <strong>Trypsin+BEN (3PTB)</strong> plus a Metadynamics barrier sandbox.
        </p>

        <div class="control-group">
          <label>1. Trajectory Playback (1L2Y · 25 PBC-Fixed Frames)</label>
          <div style="display:flex; gap:0.4rem; margin-bottom:0.45rem;">
            <button class="btn btn-primary" id="btn-play" style="flex:1; font-size:0.76rem;">Pause Movie</button>
            <span id="frame-label" class="badge badge-main" style="align-self:center;">Frame 1/25</span>
          </div>
          <input type="range" id="frame-slider" min="0" max="24" value="0" />
        </div>

        <div class="control-group">
          <label>2. Analysis &amp; Ensemble Lab</label>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.35rem;">
            <button class="btn btn-primary" data-tab="thermostat" style="font-size:0.73rem;">Thermostats &amp; Barostats</button>
            <button class="btn btn-secondary" data-tab="analysis" style="font-size:0.73rem;">RMSD / RMSF / PCA</button>
            <button class="btn btn-secondary" data-tab="block" style="font-size:0.73rem;">Block Averaging</button>
            <button class="btn btn-secondary" data-tab="meta" style="font-size:0.73rem; border-color:rgba(139,92,246,0.5);">Metadynamics (FR)</button>
          </div>
        </div>

        <div id="ctrl-analysis" style="display:none; padding:0.7rem; background:var(--bg-card); border-radius:8px; margin-bottom:0.8rem;">
          <div style="display:flex; gap:0.3rem; margin-bottom:0.5rem;">
            <button class="btn btn-primary" data-ak="rmsf" style="flex:1; font-size:0.73rem;">RMSF</button>
            <button class="btn btn-secondary" data-ak="rmsd" style="flex:1; font-size:0.73rem;">RMSD</button>
            <button class="btn btn-secondary" data-ak="pca" style="flex:1; font-size:0.73rem;">PCA</button>
          </div>
          <div style="display:flex; gap:0.3rem; margin-bottom:0.5rem;">
            <button class="btn btn-primary" data-ds="1l2y" style="flex:1; font-size:0.72rem;">1L2Y (100 ps)</button>
            <button class="btn btn-secondary" data-ds="3ptb" style="flex:1; font-size:0.72rem;">3PTB+BEN (15 ps)</button>
          </div>
          <label class="chk-row" id="wrap-unalign" style="display:none; margin-bottom:0;">
            <input type="checkbox" id="chk-unalign" />
            <span>Skip Kabsch Alignment (Drift Trap!)</span>
          </label>
        </div>

        <div id="ctrl-block" style="display:none; padding:0.7rem; background:var(--bg-card); border-radius:8px; margin-bottom:0.8rem;">
          <label style="display:flex; justify-content:space-between; font-size:0.78rem; font-weight:600; margin-bottom:0.35rem;">
            Block Size (frames) <span id="blk-val" style="color:var(--main-teal-text);">5</span>
          </label>
          <input type="range" id="blk-slider" min="1" max="20" value="5" style="width:100%;" />
          <p style="font-size:0.73rem; color:var(--text-muted); margin:0.35rem 0 0;">
            Watch estimated standard error rise from the naive correlated underestimate toward the true plateau!
          </p>
        </div>

        <div id="ctrl-meta" style="display:none; padding:0.7rem; background:var(--bg-card); border-radius:8px; margin-bottom:0.8rem;">
          <div style="display:flex; gap:0.35rem; margin-bottom:0.5rem;">
            <button class="btn btn-primary" data-mm="std" style="flex:1; font-size:0.74rem;">Standard MD</button>
            <button class="btn btn-secondary" data-mm="meta" style="flex:1; font-size:0.74rem;">Metadynamics</button>
          </div>
          <button class="btn btn-primary" id="btn-meta-reset" style="width:100%; font-size:0.75rem;">Restart in Left Energy Well</button>
        </div>

        <div style="border-top:1px solid var(--border-subtle); padding-top:0.8rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
            <span style="font-size:0.82rem; font-weight:700;">Ensembles &amp; Analysis Quiz</span>
            <span id="l5-quiz-score" class="badge badge-main">Score: 0 / 3</span>
          </div>
          <p id="l5-quiz-prompt" style="font-size:0.78rem; margin:0.25rem 0 0.5rem;"></p>
          <div id="l5-quiz-options" style="display:flex; flex-direction:column; gap:0.35rem;"></div>
          <p id="l5-quiz-feedback" style="font-size:0.76rem; margin:0.45rem 0 0; min-height:2em;"></p>
          <div style="display:flex; justify-content:space-between; margin-top:0.4rem;">
            <button class="btn btn-secondary" id="l5-prev" style="font-size:0.74rem; padding:0.3rem 0.65rem;">Prev</button>
            <button class="btn btn-secondary" id="l5-next" style="font-size:0.74rem; padding:0.3rem 0.65rem;">Next</button>
          </div>
        </div>
      </aside>

      <section class="stage-col">
        <div id="lab5-viewport" class="viewport-3d" style="height:330px;">
          <div style="padding:1.4rem; color:var(--text-muted);">Loading GROMACS 1L2Y trajectory...</div>
        </div>

        <div class="metric-grid">
          <div class="metric-box">
            <div class="metric-label">V-rescale Temp SD</div>
            <div class="metric-value" id="m5-vstd" style="color:var(--ok-emerald);">—</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">Berendsen Temp SD</div>
            <div class="metric-value" id="m5-bstd" style="color:var(--warn-amber);">—</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">1L2Y Final RMSD</div>
            <div class="metric-value" id="m5-rmsd4">—</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">3PTB+BEN RMSD</div>
            <div class="metric-value" id="m5-rmsd2">—</div>
          </div>
        </div>

        <div class="panel">
          <strong id="plot5-title" style="font-size:0.88rem; color:var(--bioex-navy); display:block; margin-bottom:0.35rem;">Real GROMACS NVT Temperature: V-rescale vs. Berendsen</strong>
          <canvas id="plot5-canvas" width="760" height="215" class="plot-canvas-wide"></canvas>
          <div id="lab5-explain" style="margin-top:0.5rem; font-size:0.82rem; color:var(--text-muted);"></div>
        </div>
      </section>
    </div>
  `;

  function renderFrame() {
    if (!viewer || !frames.length || destroyed) return;
    viewer.removeAllModels();
    const m = viewer.addModel(frames[frameIdx], 'pdb');
    if (data4 && data4.rmsf && data4.rmsf.nm.length) {
      const vals = data4.rmsf.nm;
      const minV = Math.min(...vals), maxV = Math.max(...vals);
      m.setStyle(
        {},
        {
          cartoon: {
            colorfunc: (atom) => {
              const idx = Math.max(0, Math.min(vals.length - 1, atom.resi - 1));
              return rmsfColor(vals[idx], minV, maxV);
            },
          },
          stick: { radius: 0.12, colorfunc: (atom) => rmsfColor(vals[Math.max(0, Math.min(vals.length - 1, atom.resi - 1))], minV, maxV) },
        }
      );
    } else {
      m.setStyle({}, { cartoon: { color: '#14b8a6' } });
    }
    if (frameIdx === 0) viewer.zoomTo();
    viewer.render();
    container.querySelector('#frame-label').textContent = `Frame ${frameIdx + 1}/${frames.length}`;
    container.querySelector('#frame-slider').value = String(frameIdx);
  }

  function baseDoubleWell(x) {
    return 2.6 * (x ** 4 - 2.1 * x ** 2) + 0.25 * x + 2.6;
  }

  function evalBias(x) {
    let b = 0;
    for (let i = 0; i < metaHills.length; i++) {
      const dx = x - metaHills[i];
      b += 0.22 * Math.exp(-(dx * dx) / 0.045);
    }
    return b;
  }

  function stepMeta() {
    const h = 0.005;
    const totalV = (x) => baseDoubleWell(x) + (metaMode === 'meta' ? evalBias(x) : 0);
    const force = -(totalV(metaPos + h) - totalV(metaPos - h)) / (2 * h);
    // Langevin-like thermal kick + damping
    metaVel = 0.92 * metaVel + 0.04 * force + (Math.random() - 0.5) * 0.18;
    metaPos = Math.max(-1.75, Math.min(1.75, metaPos + 0.14 * metaVel));
    metaStep += 1;
    if (metaMode === 'meta' && metaStep % 7 === 0 && metaHills.length < 85) {
      metaHills.push(metaPos);
    }
  }

  function drawPlot() {
    const pal = getThemePalette();
    const canvas = container.querySelector('#plot5-canvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.fillStyle = pal.bgCanvas;
    ctx.fillRect(0, 0, w, h);

    const padL = 62, padR = 24, padT = 36, padB = 30;
    const pw = w - padL - padR, ph = h - padT - padB;
    const expEl = container.querySelector('#lab5-explain');

    if (activeTab === 'thermostat') {
      if (!data4) return;
      ctx.strokeStyle = pal.axis;
      ctx.strokeRect(padL, padT, pw, ph);
      const y1 = data4.nvt_vrescale.temp_k;
      const y2 = data4.nvt_berendsen.temp_k;
      const all = y1.concat(y2);
      const minY = Math.min(...all), maxY = Math.max(...all);
      const span = Math.max(1, maxY - minY);

      const drawLine = (arr, col) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.beginPath();
        arr.forEach((v, i) => {
          const px = padL + (i / (arr.length - 1)) * pw;
          const py = padT + ph - ((v - minY) / span) * ph;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      };
      drawLine(y1, pal.emerald);
      drawLine(y2, pal.amber);
      ctx.font = 'bold 11.5px Inter, sans-serif';
      ctx.fillStyle = pal.emerald;
      ctx.fillText(`● V-rescale (SD ${data4.meta.vrescale_temp_std} K — true canonical spread)`, padL, 19);
      ctx.fillStyle = pal.amber;
      ctx.fillText(`● Berendsen (SD ${data4.meta.berendsen_temp_std} K — artificially damped)`, padL + 335, 19);
      expEl.innerHTML =
        '<strong>Thermostat &amp; Barostat Rule:</strong> <code>V-rescale</code> (T) and <code>C-rescale</code> (P) include stochastic terms for exact NVT/NPT thermodynamics. GROMACS 2025.4 refuses <code>Berendsen</code> for production runs without <code>-maxwarn</code>.';
    } else if (activeTab === 'analysis') {
      const ds = datasetKey === '1l2y' ? data4 : data2;
      if (!ds) return;
      ctx.strokeStyle = pal.axis;
      ctx.strokeRect(padL, padT, pw, ph);

      if (analysisKind === 'rmsf') {
        const ys = ds.rmsf.nm;
        const maxY = Math.max(...ys) * 1.1;
        const bw = pw / ys.length;
        ys.forEach((v, i) => {
          const bh = (v / maxY) * ph;
          ctx.fillStyle = rmsfColor(v, Math.min(...ys), Math.max(...ys));
          ctx.fillRect(padL + i * bw, padT + ph - bh, Math.max(1.5, bw - 1), bh);
        });
        ctx.fillStyle = pal.text;
        ctx.font = 'bold 11.5px Inter, sans-serif';
        ctx.fillText(`${datasetKey.toUpperCase()} Per-Residue RMSF (nm) — Flexible Loops vs. Rigid Core`, padL, 19);
        expEl.innerHTML =
          '<strong>RMSF (Per-Residue):</strong> Red bars match red flexible loop/terminus regions in the 3D Trp-cage movie above; blue bars are the rigid hydrophobic core.';
      } else if (analysisKind === 'rmsd') {
        const ys = ds.rmsd.nm.map((v, i) => (unalignedTrap ? v + 0.012 * i : v));
        const minY = 0, maxY = Math.max(0.25, Math.max(...ys) * 1.1);
        ctx.strokeStyle = unalignedTrap ? pal.rose : pal.teal;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ys.forEach((v, i) => {
          const px = padL + (i / Math.max(1, ys.length - 1)) * pw;
          const py = padT + ph - ((v - minY) / (maxY - minY)) * ph;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.fillStyle = unalignedTrap ? pal.rose : pal.text;
        ctx.font = 'bold 11.5px Inter, sans-serif';
        ctx.fillText(
          unalignedTrap
            ? 'Unaligned Drift Trap! Rigid protein diffusion/tumbling fakes unfolding'
            : `${datasetKey.toUpperCase()} Aligned Backbone RMSD (nm) vs. Time`,
          padL,
          19
        );
        expEl.innerHTML =
          '<strong>RMSD (Time Series):</strong> Measures global drift over time. Always align backbone via Kabsch superposition first, or tumbling mimics unfolding!';
      } else {
        const pc1 = data4 ? data4.pca.pc1 : [];
        const pc2 = data4 ? data4.pca.pc2 : [];
        if (!pc1.length) return;
        const minX = Math.min(...pc1), maxX = Math.max(...pc1);
        const minY = Math.min(...pc2), maxY = Math.max(...pc2);
        pc1.forEach((x, i) => {
          const px = padL + ((x - minX) / Math.max(1e-4, maxX - minX)) * pw;
          const py = padT + ph - ((pc2[i] - minY) / Math.max(1e-4, maxY - minY)) * ph;
          const t = i / pc1.length;
          ctx.fillStyle = `rgb(${Math.round(40 + 185 * t)}, ${Math.round(136 - 45 * t)}, ${Math.round(180 - 110 * t)})`;
          ctx.beginPath();
          ctx.arc(px, py, 3.6, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.fillStyle = pal.text;
        ctx.font = 'bold 11.5px Inter, sans-serif';
        ctx.fillText('1L2Y PCA Essential Dynamics (PC1 vs PC2, Teal Start → Amber End)', padL, 19);
        expEl.innerHTML =
          '<strong>PCA Maths:</strong> Eigendecomposition of the 3N×3N positional covariance matrix isolates dominant collective motions (PC1/PC2) from random thermal noise.';
      }
    } else if (activeTab === 'block') {
      if (!data4) return;
      ctx.strokeStyle = pal.axis;
      ctx.strokeRect(padL, padT, pw, ph);
      const vals = data4.rmsd.nm;
      const sePoints = [];
      for (let b = 1; b <= 20; b++) {
        const nb = Math.floor(vals.length / b);
        if (nb < 3) break;
        const means = [];
        for (let k = 0; k < nb; k++) {
          let sum = 0;
          for (let j = 0; j < b; j++) sum += vals[k * b + j];
          means.push(sum / b);
        }
        const mAvg = means.reduce((a, c) => a + c, 0) / nb;
        const variance = means.reduce((a, c) => a + (c - mAvg) ** 2, 0) / (nb - 1);
        sePoints.push({ b, se: Math.sqrt(variance / nb) });
      }
      const maxSe = Math.max(...sePoints.map((p) => p.se)) * 1.15;
      ctx.strokeStyle = pal.teal;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      sePoints.forEach((pt, idx) => {
        const px = padL + ((pt.b - 1) / Math.max(1, sePoints.length - 1)) * pw;
        const py = padT + ph - (pt.se / maxSe) * ph;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      const cur = sePoints.find((p) => p.b === blockSize) || sePoints[sePoints.length - 1];
      if (cur) {
        const cx = padL + ((cur.b - 1) / Math.max(1, sePoints.length - 1)) * pw;
        const cy = padT + ph - (cur.se / maxSe) * ph;
        ctx.fillStyle = pal.amber;
        ctx.beginPath();
        ctx.arc(cx, cy, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.text;
        ctx.font = 'bold 11.5px Inter, sans-serif';
        ctx.fillText(`Block Size B = ${cur.b} frames → True Error Estimate = ±${cur.se.toFixed(4)} nm`, padL, 19);
      }
      expEl.innerHTML =
        '<strong>Why Naive Error Lies:</strong> At <code>B = 1</code>, correlated adjacent frames understate error. As <code>B</code> grows past the autocorrelation time, the curve plateaus (or keeps climbing if the run is too short!).';
    } else {
      ctx.strokeStyle = pal.axis;
      ctx.strokeRect(padL, padT, pw, ph);
      const xMin = -1.8, xMax = 1.8;
      const toPx = (x) => padL + ((x - xMin) / (xMax - xMin)) * pw;
      const toPy = (y) => padT + ph - ((y + 0.85) / 6.25) * ph;

      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, padT, pw, ph);
      ctx.clip();

      ctx.strokeStyle = pal.muted;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      for (let i = 0; i <= 140; i++) {
        const x = xMin + (i / 140) * (xMax - xMin);
        const y = baseDoubleWell(x);
        if (i === 0) ctx.moveTo(toPx(x), toPy(y));
        else ctx.lineTo(toPx(x), toPy(y));
      }
      ctx.stroke();
      ctx.setLineDash([]);

      if (metaMode === 'meta') {
        ctx.strokeStyle = pal.purple;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let i = 0; i <= 140; i++) {
          const x = xMin + (i / 140) * (xMax - xMin);
          const y = baseDoubleWell(x) + evalBias(x);
          if (i === 0) ctx.moveTo(toPx(x), toPy(y));
          else ctx.lineTo(toPx(x), toPy(y));
        }
        ctx.stroke();
      }

      const curY = baseDoubleWell(metaPos) + (metaMode === 'meta' ? evalBias(metaPos) : 0);
      ctx.fillStyle = metaPos > 0.2 ? pal.emerald : pal.amber;
      ctx.beginPath();
      ctx.arc(toPx(metaPos), toPy(curY) - 6, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = pal.text;
      ctx.font = 'bold 11.5px Inter, sans-serif';
      ctx.fillText(
        metaMode === 'meta'
          ? `Metadynamics (Purple = Sand Hills: ${metaHills.length} deposited) → ${metaPos > 0.2 ? 'Escaped Barrier!' : 'Filling Left Well...'}`
          : 'Standard MD: Trapped in Left Minimum (Cannot Cross Barrier)',
        padL,
        19
      );
      expEl.innerHTML =
        '<strong>Further Reading (Metadynamics):</strong> Standard MD bounces inside the left well endlessly. Metadynamics deposits Gaussian repulsive "sand hills" until the system spills over the energy barrier.';
    }
  }

  function startMetaLoop() {
    if (metaTimer) clearInterval(metaTimer);
    metaTimer = setInterval(() => {
      if (destroyed || activeTab !== 'meta') return;
      stepMeta();
      drawPlot();
    }, 65);
  }

  function syncUI() {
    container.querySelectorAll('[data-tab]').forEach((b) => {
      const active = b.dataset.tab === activeTab;
      const cls = active ? (b.dataset.tab === 'meta' ? 'btn-purple' : 'btn-primary') : 'btn-secondary';
      b.className = `btn ${cls}`;
    });
    container.querySelectorAll('[data-ak]').forEach((b) => {
      b.className = `btn ${b.dataset.ak === analysisKind ? 'btn-primary' : 'btn-secondary'}`;
    });
    container.querySelectorAll('[data-ds]').forEach((b) => {
      b.className = `btn ${b.dataset.ds === datasetKey ? 'btn-primary' : 'btn-secondary'}`;
    });
    container.querySelectorAll('[data-mm]').forEach((b) => {
      b.className = `btn ${b.dataset.mm === metaMode ? 'btn-primary' : 'btn-secondary'}`;
    });

    container.querySelector('#ctrl-analysis').style.display = activeTab === 'analysis' ? 'block' : 'none';
    container.querySelector('#wrap-unalign').style.display = analysisKind === 'rmsd' ? 'flex' : 'none';
    container.querySelector('#ctrl-block').style.display = activeTab === 'block' ? 'block' : 'none';
    container.querySelector('#ctrl-meta').style.display = activeTab === 'meta' ? 'block' : 'none';

    const titles = {
      thermostat: 'Real GROMACS NVT Temperature: V-rescale vs. Berendsen',
      analysis: 'Real GROMACS Trajectory Analysis (RMSF / RMSD / PCA)',
      block: 'Block Averaging: Estimating True Error & Convergence',
      meta: 'Further Reading · Standard MD Trap vs. Metadynamics',
    };
    container.querySelector('#plot5-title').textContent = titles[activeTab];
    drawPlot();
  }

  function updateQuiz() {
    const sc = SCENARIOS[scenarioIdx];
    container.querySelector('#l5-quiz-score').textContent = `Score: ${score} / ${SCENARIOS.length}`;
    container.querySelector('#l5-quiz-prompt').textContent = sc.prompt;
    const optsEl = container.querySelector('#l5-quiz-options');
    const fbEl = container.querySelector('#l5-quiz-feedback');
    fbEl.textContent = '';
    optsEl.innerHTML = '';
    sc.options.forEach((opt) => {
      const btn = document.createElement('button');
      btn.className = 'btn btn-secondary';
      btn.style.cssText = 'text-align:left; justify-content:flex-start; font-size:0.72rem; padding:0.32rem 0.55rem; line-height:1.28; white-space:normal;';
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
          container.querySelector('#l5-quiz-score').textContent = `Score: ${score} / ${SCENARIOS.length}`;
        } else {
          btn.style.borderColor = 'var(--danger-rose)';
          btn.style.background = 'rgba(244,63,94,0.14)';
          fbEl.style.color = 'var(--danger-rose)';
          fbEl.textContent = 'Not quite—revisit ensemble physics and autocorrelation in MD.';
        }
      });
      optsEl.appendChild(btn);
    });
  }

  container.querySelector('#btn-play').addEventListener('click', (e) => {
    playing = !playing;
    e.target.textContent = playing ? 'Pause Movie' : 'Play Movie';
  });
  container.querySelector('#frame-slider').addEventListener('input', (e) => {
    playing = false;
    container.querySelector('#btn-play').textContent = 'Play Movie';
    frameIdx = Number(e.target.value);
    renderFrame();
  });

  container.querySelectorAll('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      activeTab = b.dataset.tab;
      syncUI();
    })
  );
  container.querySelectorAll('[data-ak]').forEach((b) =>
    b.addEventListener('click', () => {
      analysisKind = b.dataset.ak;
      syncUI();
    })
  );
  container.querySelectorAll('[data-ds]').forEach((b) =>
    b.addEventListener('click', () => {
      datasetKey = b.dataset.ds;
      syncUI();
    })
  );
  container.querySelector('#chk-unalign').addEventListener('change', (e) => {
    unalignedTrap = e.target.checked;
    drawPlot();
  });
  container.querySelector('#blk-slider').addEventListener('input', (e) => {
    blockSize = Number(e.target.value);
    container.querySelector('#blk-val').textContent = String(blockSize);
    drawPlot();
  });
  container.querySelectorAll('[data-mm]').forEach((b) =>
    b.addEventListener('click', () => {
      metaMode = b.dataset.mm;
      metaPos = -1.15;
      metaVel = 0;
      metaHills = [];
      metaStep = 0;
      syncUI();
    })
  );
  container.querySelector('#btn-meta-reset').addEventListener('click', () => {
    metaPos = -1.15;
    metaVel = 0;
    metaHills = [];
    metaStep = 0;
    drawPlot();
  });
  container.querySelector('#l5-prev').addEventListener('click', () => {
    scenarioIdx = (scenarioIdx - 1 + SCENARIOS.length) % SCENARIOS.length;
    updateQuiz();
  });
  container.querySelector('#l5-next').addEventListener('click', () => {
    scenarioIdx = (scenarioIdx + 1) % SCENARIOS.length;
    updateQuiz();
  });

  updateQuiz();
  syncUI();
  startMetaLoop();

  Promise.all([
    fetch('./data/case4_gmx.json').then((r) => r.json()),
    fetch('./data/case2_md.json').then((r) => r.json()),
  ])
    .then(([d4, d2]) => {
      if (destroyed) return;
      data4 = d4;
      data2 = d2;

      container.querySelector('#m5-vstd').textContent = `${d4.meta.vrescale_temp_std} K`;
      container.querySelector('#m5-bstd').textContent = `${d4.meta.berendsen_temp_std} K`;
      container.querySelector('#m5-rmsd4').textContent = `${d4.rmsd.nm[d4.rmsd.nm.length - 1].toFixed(3)} nm`;
      container.querySelector('#m5-rmsd2').textContent = `${d2.rmsd.nm[d2.rmsd.nm.length - 1].toFixed(3)} nm`;

      frames = d4.pdb_frames_text
        .split('ENDMDL')
        .map((s) => s.trim())
        .filter((s) => s.includes('ATOM'))
        .map((s) => `${s}\nENDMDL\n`);
      const slider = container.querySelector('#frame-slider');
      slider.max = String(Math.max(0, frames.length - 1));

      const vp = container.querySelector('#lab5-viewport');
      vp.innerHTML = '';
      viewer = window.$3Dmol.createViewer(vp, { backgroundColor: getThemePalette().bg3d });
      renderFrame();
      drawPlot();

      playTimer = setInterval(() => {
        if (destroyed || !playing || !frames.length) return;
        frameIdx = (frameIdx + 1) % frames.length;
        renderFrame();
      }, 220);
    })
    .catch((err) => {
      container.querySelector('#lab5-viewport').innerHTML = `<div style="padding:1.4rem; color:var(--danger-rose);">Failed to load Case 4/2 MD data: ${err.message}</div>`;
    });

  const onTheme = () => {
    drawPlot();
    if (viewer) {
      viewer.setBackgroundColor(getThemePalette().bg3d);
      renderFrame();
    }
  };
  window.addEventListener('bioex-theme-change', onTheme);

  return () => {
    destroyed = true;
    window.removeEventListener('bioex-theme-change', onTheme);
    if (playTimer) clearInterval(playTimer);
    if (metaTimer) clearInterval(metaTimer);
    viewer = null;
  };
}
