import { getThemePalette } from '../theme.js';

const SCENARIOS = [
  {
    prompt:
      'Scenario 1: ClusPro returns Cluster 0 (24 poses, center energy -985) and an isolated single pose at -1195 (cluster size 1). Which should you trust first?',
    options: [
      { label: 'The -1195 single pose—lower energy always beats cluster size', ok: false },
      { label: 'Cluster 0 (size 24)—true binding sits in a broad funnel hit repeatedly; a lone deep spike is usually an artifact', ok: true },
      { label: 'Average the two coordinates together', ok: false },
    ],
    explain:
      'Correct! ClusPro ranks by cluster population (within 9 Å greedy radius) because real binding modes have conformational entropy and appear from many initial trajectories.',
  },
  {
    prompt:
      'Scenario 2: Mutagenesis showed mutating Residue 12 disrupts binding, so you feed Residue 12 as a HADDOCK Active AIR—even though Residue 12 actually sits buried/allosteric far from the interface. What happens?',
    options: [
      { label: 'HADDOCK ignores bad AIRs automatically during it0', ok: false },
      { label: 'HADDOCK penalizes every pose not touching Residue 12, forcing Barstar onto the wrong surface patch', ok: true },
      { label: 'ClusPro uses the exact same AIR restraints', ok: false },
    ],
    explain:
      'Spot on! HADDOCK is data-driven ("garbage-in, garbage-out"). False AIRs hijack the search—when uncertain, cross-check with blind ClusPro.',
  },
  {
    prompt:
      'Scenario 3: You know nothing about the interface, AND one partner undergoes a 15 Å domain hinge motion upon binding. Why can ClusPro miss the true complex?',
    options: [
      { label: 'FFT only evaluates translations, not rotations', ok: false },
      { label: 'PIPER treats both proteins as rigid blocks during the 70,000-rotation FFT sweep, so a closed/open mismatch breaks shape complementarity', ok: true },
      { label: 'DARS only works on nucleic acids', ok: false },
    ],
    explain:
      'Exactly! Rigid FFT requires compatible bound-like shapes. For large induced-fit rearrangements, try AI co-folding (Boltz-2 / AF-Multimer) or flexible refinement.',
  },
];

// Minimal 1D radix-2 Cooley-Tukey FFT in-place for N=32
function fft1d(re, im, invert = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((2 * Math.PI) / len) * (invert ? 1 : -1);
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1, wIm = 0;
      for (let j = 0; j < len / 2; j++) {
        const uRe = re[i + j], uIm = im[i + j];
        const vRe = re[i + j + len / 2] * wRe - im[i + j + len / 2] * wIm;
        const vIm = re[i + j + len / 2] * wIm + im[i + j + len / 2] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + len / 2] = uRe - vRe;
        im[i + j + len / 2] = uIm - vIm;
        const nxtRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nxtRe;
      }
    }
  }
  if (invert) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

function fft2d(re, im, n, invert = false) {
  const rowRe = new Float64Array(n);
  const rowIm = new Float64Array(n);
  for (let y = 0; y < n; y++) {
    const off = y * n;
    for (let x = 0; x < n; x++) {
      rowRe[x] = re[off + x];
      rowIm[x] = im[off + x];
    }
    fft1d(rowRe, rowIm, invert);
    for (let x = 0; x < n; x++) {
      re[off + x] = rowRe[x];
      im[off + x] = rowIm[x];
    }
  }
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      rowRe[y] = re[y * n + x];
      rowIm[y] = im[y * n + x];
    }
    fft1d(rowRe, rowIm, invert);
    for (let y = 0; y < n; y++) {
      re[y * n + x] = rowRe[y];
      im[y * n + x] = rowIm[y];
    }
  }
}

function buildShapeA(n) {
  // Concave lock pocket on the right side of Protein A
  const grid = new Float64Array(n * n);
  const cx = 13, cy = 16;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = x - cx, dy = y - cy;
      const r = Math.hypot(dx, dy);
      const inPocketNotch = Math.hypot(x - 19, y - 16) < 4.3;
      if (r < 7.8 && !inPocketNotch) grid[y * n + x] = -4.0;
    }
  }
  // Favorable surface rim (+1.5) around occupied core
  const out = Float64Array.from(grid);
  for (let y = 1; y < n - 1; y++) {
    for (let x = 1; x < n - 1; x++) {
      if (grid[y * n + x] === 0) {
        const adj =
          grid[y * n + x + 1] < 0 ||
          grid[y * n + x - 1] < 0 ||
          grid[(y + 1) * n + x] < 0 ||
          grid[(y - 1) * n + x] < 0;
        if (adj) out[y * n + x] = 1.5;
      }
    }
  }
  return out;
}

function buildShapeB(n, angleDeg) {
  // Complementary key protrusion that locks into A's notch at angleDeg = 0
  const grid = new Float64Array(n * n);
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  const cx = 16, cy = 16;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const rx = c * (x - cx) + s * (y - cy);
      const ry = -s * (x - cx) + c * (y - cy);
      const mainBody = Math.hypot(rx - 2.0, ry) < 5.3;
      const keyBump = Math.hypot(rx + 4.2, ry) < 3.4;
      if (mainBody || keyBump) grid[y * n + x] = -4.0;
    }
  }
  const out = Float64Array.from(grid);
  for (let y = 1; y < n - 1; y++) {
    for (let x = 1; x < n - 1; x++) {
      if (grid[y * n + x] === 0) {
        const adj =
          grid[y * n + x + 1] < 0 ||
          grid[y * n + x - 1] < 0 ||
          grid[(y + 1) * n + x] < 0 ||
          grid[(y - 1) * n + x] < 0;
        if (adj) out[y * n + x] = 1.5;
      }
    }
  }
  return out;
}

export function mountLab3(container) {
  let destroyed = false;
  let data = null;
  let viewer = null;
  let poseMode = 'cluspro'; // cluspro | spike | haddock_good | haddock_bad
  let angleDeg = 120;
  let plotTab = 'fft'; // fft | cluster
  let rankMode = 'size'; // size | lowest_energy

  let scenarioIdx = 0;
  let score = 0;
  let answered = [false, false, false];

  const N = 32;
  const gridA = buildShapeA(N);
  const fftARe = Float64Array.from(gridA);
  const fftAIm = new Float64Array(N * N);
  fft2d(fftARe, fftAIm, N, false);

  container.innerHTML = `
    <div class="grid-2">
      <aside class="panel">
        <span class="badge badge-main">Module 1 · Lab 3</span>
        <h2 style="margin:0.55rem 0 0.35rem; font-size:1.22rem;">FFT Spin &amp; Cluster Consensus</h2>
        <p style="color:var(--text-muted); font-size:0.83rem; margin-top:0;">
          <strong>Case 3: Barnase + Barstar (1BRS).</strong> Compare blind <strong>ClusPro</strong> (<code>PIPER + FFT</code> + cluster size) vs. data-driven <strong>HADDOCK</strong> (<code>AIRs</code>).
        </p>

        <div class="control-group">
          <label>1. 3D Complex Pose Mode</label>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.35rem;">
            <button class="btn btn-primary" data-pm="cluspro" style="font-size:0.74rem;">ClusPro Cluster #0 (24)</button>
            <button class="btn btn-secondary" data-pm="spike" style="font-size:0.74rem;">Energy Spike Trap (1)</button>
            <button class="btn btn-secondary" data-pm="haddock_good" style="font-size:0.74rem;">HADDOCK Valid AIRs</button>
            <button class="btn btn-secondary" data-pm="haddock_bad" style="font-size:0.74rem;">HADDOCK Wrong AIRs</button>
          </div>
        </div>

        <div style="border-top:1px solid var(--border-subtle); padding-top:0.8rem; margin-bottom:0.85rem;">
          <div style="font-size:0.84rem; font-weight:700; margin-bottom:0.45rem;">2. Algorithm Visualizer</div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.35rem; margin-bottom:0.65rem;">
            <button class="btn btn-primary" data-ptab="fft" style="font-size:0.75rem;">2D FFT Spin Sweep</button>
            <button class="btn btn-secondary" data-ptab="cluster" style="font-size:0.75rem;">9 Å Cluster vs Spike</button>
          </div>

          <div id="ctrl-fft" class="control-group">
            <label>Rotate Partner B (θ) <span id="angle-val" style="color:var(--main-teal-text);">120°</span></label>
            <input type="range" id="angle-slider" min="0" max="350" step="5" value="120" />
            <p style="font-size:0.74rem; color:var(--text-muted); margin:0.35rem 0 0;">
              Drag θ toward <code>0°</code> to watch 2D FFT score all 1,024 translations at once and snap onto the complementary lock!
            </p>
          </div>

          <div id="ctrl-cluster" style="display:none; margin-bottom:0.6rem;">
            <div style="font-size:0.78rem; font-weight:600; margin-bottom:0.35rem;">Ranking Criterion</div>
            <div style="display:flex; gap:0.35rem;">
              <button class="btn btn-primary" data-rank="size" style="flex:1; font-size:0.73rem;">ClusPro (Cluster Size)</button>
              <button class="btn btn-secondary" data-rank="lowest_energy" style="flex:1; font-size:0.73rem;">Naive (Lowest E)</button>
            </div>
          </div>
        </div>

        <div style="border-top:1px solid var(--border-subtle); padding-top:0.8rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
            <span style="font-size:0.82rem; font-weight:700;">Protein–Protein Quiz</span>
            <span id="l3-quiz-score" class="badge badge-main">Score: 0 / 3</span>
          </div>
          <p id="l3-quiz-prompt" style="font-size:0.78rem; margin:0.25rem 0 0.5rem;"></p>
          <div id="l3-quiz-options" style="display:flex; flex-direction:column; gap:0.35rem;"></div>
          <p id="l3-quiz-feedback" style="font-size:0.76rem; margin:0.45rem 0 0; min-height:2em;"></p>
          <div style="display:flex; justify-content:space-between; margin-top:0.4rem;">
            <button class="btn btn-secondary" id="l3-prev" style="font-size:0.74rem; padding:0.3rem 0.65rem;">Prev</button>
            <button class="btn btn-secondary" id="l3-next" style="font-size:0.74rem; padding:0.3rem 0.65rem;">Next</button>
          </div>
        </div>
      </aside>

      <section class="stage-col">
        <div id="lab3-viewport" class="viewport-3d" style="height:355px;">
          <div style="padding:1.4rem; color:var(--text-muted);">Loading 1BRS Barnase–Barstar complex...</div>
        </div>

        <div class="metric-grid">
          <div class="metric-box">
            <div class="metric-label">Cluster Size</div>
            <div class="metric-value" id="m3-size">—</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">Score / Energy</div>
            <div class="metric-value" id="m3-energy">—</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">Interface RMSD</div>
            <div class="metric-value" id="m3-irmsd">—</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">FFT Peak Corr</div>
            <div class="metric-value" id="m3-fft" style="color:var(--main-teal-text);">—</div>
          </div>
        </div>

        <div class="panel">
          <strong id="viz3-title" style="font-size:0.88rem; color:var(--bioex-navy); display:block; margin-bottom:0.4rem;">Live 2D FFT Cross-Correlation (Protein A + Rotated Protein B → All Translations)</strong>
          <canvas id="viz3-canvas" class="plot-canvas-wide" width="760" height="220"></canvas>
          <div id="lab3-explain" style="margin-top:0.55rem; font-size:0.82rem; color:var(--text-muted);"></div>
        </div>
      </section>
    </div>
  `;

  function render3D() {
    if (!viewer || !data || destroyed) return;
    viewer.removeAllModels();

    const mA = viewer.addModel(data.barnase_pdb, 'pdb');
    mA.setStyle({}, { cartoon: { color: '#14b8a6' } });

    const sizeEl = container.querySelector('#m3-size');
    const enEl = container.querySelector('#m3-energy');
    const irmsdEl = container.querySelector('#m3-irmsd');
    const explainEl = container.querySelector('#lab3-explain');

    if (poseMode === 'cluspro') {
      const mB = viewer.addModel(data.barstar_native_pdb, 'pdb');
      mB.setStyle({}, { cartoon: { color: '#f59e0b' } });
      mA.setStyle({ resi: data.meta.barnase_hotspots }, { stick: { color: '#38bdf8', radius: 0.25 } });
      mB.setStyle({ resi: data.meta.barstar_hotspots }, { stick: { color: '#fb7185', radius: 0.25 } });
      sizeEl.textContent = '24 poses';
      sizeEl.style.color = 'var(--ok-emerald)';
      enEl.textContent = '-985 (center)';
      irmsdEl.textContent = '1.4 Å';
      irmsdEl.style.color = 'var(--ok-emerald)';
      explainEl.innerHTML =
        '<strong>ClusPro Cluster #0 (Top Pick):</strong> 24 independent poses within 9 Å landed on the true electrostatic hotspot (Barnase Lys27/Arg59/Arg83/Arg87/His102 ↔ Barstar Asp35/Asp39/Glu76).';
    } else if (poseMode === 'spike') {
      const mB = viewer.addModel(data.barstar_spike_pdb, 'pdb');
      mB.setStyle({}, { cartoon: { color: '#f43f5e' } });
      sizeEl.textContent = '1 pose';
      sizeEl.style.color = 'var(--danger-rose)';
      enEl.textContent = '-1195 (spike!)';
      irmsdEl.textContent = '22.4 Å';
      irmsdEl.style.color = 'var(--danger-rose)';
      explainEl.innerHTML =
        '<strong style="color:var(--danger-rose);">Isolated Energy Artifact:</strong> This lone pose had the single lowest energy (-1195), yet its cluster size is 1! ClusPro rejects it because a genuine biological funnel attracts a large consensus cluster.';
    } else if (poseMode === 'haddock_good') {
      const mB = viewer.addModel(data.barstar_native_pdb, 'pdb');
      mB.setStyle({}, { cartoon: { color: '#34d399' } });
      mA.setStyle({ resi: data.meta.barnase_hotspots }, { stick: { color: '#38bdf8', radius: 0.3 } });
      mB.setStyle({ resi: data.meta.barstar_hotspots }, { stick: { color: '#f43f5e', radius: 0.3 } });
      sizeEl.textContent = 'AIR-guided';
      sizeEl.style.color = 'var(--ok-emerald)';
      enEl.textContent = 'it0→it1→H2O';
      irmsdEl.textContent = '< 1.0 Å';
      irmsdEl.style.color = 'var(--ok-emerald)';
      explainEl.innerHTML =
        '<strong>HADDOCK with Valid AIRs:</strong> Experimental hotspots (blue &amp; red sticks) constrain <code>it0</code> rigid search, then semi-flexible <code>it1</code> &amp; water refinement lock side chains tightly.';
    } else {
      const mB = viewer.addModel(data.barstar_wrong_air_pdb, 'pdb');
      mB.setStyle({}, { cartoon: { color: '#a855f7' } });
      mA.setStyle({ resi: [10, 12, 14] }, { stick: { color: '#f43f5e', radius: 0.32 } });
      sizeEl.textContent = 'Wrong AIR';
      sizeEl.style.color = 'var(--danger-rose)';
      enEl.textContent = 'Penalized!';
      irmsdEl.textContent = '> 20 Å';
      irmsdEl.style.color = 'var(--danger-rose)';
      explainEl.innerHTML =
        '<strong style="color:var(--danger-rose);">HADDOCK Garbage-In Trap:</strong> Feeding erroneous residues (10, 12, 14 in red) penalizes the real binding site and drags Barstar onto the wrong side of Barnase.';
    }

    viewer.zoomTo();
    viewer.render();
  }

  function drawGridPanel(ctx, grid, x0, y0, size, title, isCorr = false) {
    const pal = getThemePalette();
    const cell = size / N;
    let minV = Infinity, maxV = -Infinity;
    if (isCorr) {
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] < minV) minV = grid[i];
        if (grid[i] > maxV) maxV = grid[i];
      }
    }
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const v = grid[y * N + x];
        if (!isCorr) {
          ctx.fillStyle = v < 0 ? '#184878' : v > 0 ? '#288888' : pal.bgCanvas;
        } else {
          const t = Math.max(0, Math.min(1, (v - minV) / Math.max(1e-6, maxV - minV)));
          if (pal.dark) {
            const r = Math.round(11 + 235 * Math.pow(t, 2.2));
            const g = Math.round(19 + 185 * Math.pow(t, 1.3));
            const b = Math.round(32 + 120 * t);
            ctx.fillStyle = `rgb(${r},${g},${b})`;
          } else {
            const r = Math.round(240 - 136 * Math.pow(t, 1.2));
            const g = Math.round(245 - 170 * Math.pow(t, 1.4));
            const b = Math.round(250 - 95 * t);
            ctx.fillStyle = `rgb(${r},${g},${b})`;
          }
        }
        ctx.fillRect(x0 + x * cell, y0 + y * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
    ctx.strokeStyle = pal.axis;
    ctx.strokeRect(x0, y0, size, size);
    ctx.fillStyle = pal.text;
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(title, x0 + 4, y0 - 7);
  }

  function drawVizCanvas() {
    const pal = getThemePalette();
    const canvas = container.querySelector('#viz3-canvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.fillStyle = pal.bgCanvas;
    ctx.fillRect(0, 0, w, h);

    const gridB = buildShapeB(N, angleDeg);
    const bRe = Float64Array.from(gridB);
    const bIm = new Float64Array(N * N);
    fft2d(bRe, bIm, N, false);

    // Cross-correlation: IFFT( FFT(A) * conj(FFT(B)) )
    const cRe = new Float64Array(N * N);
    const cIm = new Float64Array(N * N);
    for (let i = 0; i < N * N; i++) {
      cRe[i] = fftARe[i] * bRe[i] + fftAIm[i] * bIm[i];
      cIm[i] = fftAIm[i] * bRe[i] - fftARe[i] * bIm[i];
    }
    fft2d(cRe, cIm, N, true);

    // fftshift for centered visualization
    const shifted = new Float64Array(N * N);
    let peak = -Infinity;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const sy = (y + N / 2) % N;
        const sx = (x + N / 2) % N;
        const val = cRe[y * N + x];
        shifted[sy * N + sx] = val;
        if (val > peak) peak = val;
      }
    }
    container.querySelector('#m3-fft').textContent = peak.toFixed(1);

    if (plotTab === 'fft') {
      const boxSize = 180;
      const topY = 26;
      drawGridPanel(ctx, gridA, 28, topY, boxSize, 'Protein A (Teal=Rim, Navy=Core)');
      drawGridPanel(ctx, gridB, 284, topY, boxSize, `Partner B (θ = ${angleDeg}°)`);
      drawGridPanel(ctx, shifted, 540, topY, boxSize, `FFT Translation Map (Peak: ${peak.toFixed(0)})`, true);
      ctx.fillStyle = pal.muted;
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('★', 240, 124);
      ctx.fillText('→', 500, 124);
    } else if (data) {
      const padL = 65, padR = 26, padT = 32, padB = 30;
      const pw = w - padL - padR, ph = h - padT - padB;
      ctx.strokeStyle = pal.axis;
      ctx.strokeRect(padL, padT, pw, ph);

      ctx.fillStyle = pal.muted;
      ctx.font = '11px sans-serif';
      ctx.fillText('Energy', 12, padT + 14);
      ctx.fillText('Interface RMSD to Native (Å) →', padL + pw / 2 - 75, h - 8);

      const xMap = (irmsd) => padL + (Math.min(25, irmsd) / 25) * pw;
      const yMap = (en) => padT + ((-850 - en) / 380) * ph;

      const colors = [pal.teal, pal.amber, pal.rose];
      data.scatter.forEach((pt) => {
        const cx = xMap(pt.irmsd);
        const cy = yMap(pt.energy);
        const isWinner =
          (rankMode === 'size' && pt.cluster === 0) ||
          (rankMode === 'lowest_energy' && pt.cluster === 2);
        ctx.fillStyle = colors[pt.cluster];
        ctx.beginPath();
        ctx.arc(cx, cy, isWinner ? 6.5 : 4.2, 0, Math.PI * 2);
        ctx.fill();
        if (isWinner) {
          ctx.strokeStyle = pal.text;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
      });

      // Place legend cleanly in header strip ABOVE plot frame (zero point collision!)
      ctx.font = 'bold 11.5px Inter, sans-serif';
      ctx.fillStyle = pal.teal;
      ctx.fillText('● Cluster 0 (Size 24 · Broad Funnel)', padL, 19);
      ctx.fillStyle = pal.amber;
      ctx.fillText('● Cluster 1 (Size 9)', padL + 260, 19);
      ctx.fillStyle = pal.rose;
      ctx.fillText('● Cluster 2 (Size 1 · Spike -1195)', padL + 425, 19);
    }
  }

  function updateQuiz() {
    const sc = SCENARIOS[scenarioIdx];
    container.querySelector('#l3-quiz-score').textContent = `Score: ${score} / ${SCENARIOS.length}`;
    container.querySelector('#l3-quiz-prompt').textContent = sc.prompt;
    const optsEl = container.querySelector('#l3-quiz-options');
    const fbEl = container.querySelector('#l3-quiz-feedback');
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
          container.querySelector('#l3-quiz-score').textContent = `Score: ${score} / ${SCENARIOS.length}`;
        } else {
          btn.style.borderColor = 'var(--danger-rose)';
          btn.style.background = 'rgba(244,63,94,0.14)';
          fbEl.style.color = 'var(--danger-rose)';
          fbEl.textContent = 'Not quite—compare cluster consensus vs. single-pose artifacts vs. restraints.';
        }
      });
      optsEl.appendChild(btn);
    });
  }

  function syncButtons() {
    container.querySelectorAll('[data-pm]').forEach((b) => {
      b.className = `btn ${b.dataset.pm === poseMode ? 'btn-primary' : 'btn-secondary'}`;
    });
    container.querySelectorAll('[data-ptab]').forEach((b) => {
      b.className = `btn ${b.dataset.ptab === plotTab ? 'btn-primary' : 'btn-secondary'}`;
    });
    container.querySelectorAll('[data-rank]').forEach((b) => {
      b.className = `btn ${b.dataset.rank === rankMode ? 'btn-primary' : 'btn-secondary'}`;
    });
    container.querySelector('#ctrl-fft').style.display = plotTab === 'fft' ? 'block' : 'none';
    container.querySelector('#ctrl-cluster').style.display = plotTab === 'cluster' ? 'block' : 'none';
    container.querySelector('#viz3-title').textContent =
      plotTab === 'fft'
        ? 'Live 2D FFT Cross-Correlation (Protein A + Rotated Protein B → All Translations)'
        : 'Greedy 9 Å Clustering of Top 1,000 Poses: Broad Funnel vs. Isolated Spike';
  }

  container.querySelectorAll('[data-pm]').forEach((btn) => {
    btn.addEventListener('click', () => {
      poseMode = btn.dataset.pm;
      syncButtons();
      render3D();
    });
  });

  container.querySelectorAll('[data-ptab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      plotTab = btn.dataset.ptab;
      syncButtons();
      drawVizCanvas();
    });
  });

  container.querySelectorAll('[data-rank]').forEach((btn) => {
    btn.addEventListener('click', () => {
      rankMode = btn.dataset.rank;
      syncButtons();
      drawVizCanvas();
    });
  });

  container.querySelector('#angle-slider').addEventListener('input', (e) => {
    angleDeg = Number(e.target.value);
    container.querySelector('#angle-val').textContent = `${angleDeg}°`;
    drawVizCanvas();
  });

  container.querySelector('#l3-prev').addEventListener('click', () => {
    scenarioIdx = (scenarioIdx - 1 + SCENARIOS.length) % SCENARIOS.length;
    updateQuiz();
  });
  container.querySelector('#l3-next').addEventListener('click', () => {
    scenarioIdx = (scenarioIdx + 1) % SCENARIOS.length;
    updateQuiz();
  });

  updateQuiz();
  syncButtons();
  drawVizCanvas();

  fetch('./data/case3_ppdocking.json')
    .then((r) => r.json())
    .then((json) => {
      if (destroyed) return;
      data = json;
      const vp = container.querySelector('#lab3-viewport');
      vp.innerHTML = '';
      viewer = window.$3Dmol.createViewer(vp, { backgroundColor: getThemePalette().bg3d });
      render3D();
      drawVizCanvas();
    })
    .catch((err) => {
      container.querySelector('#lab3-viewport').innerHTML = `<div style="padding:1.4rem; color:var(--danger-rose);">Failed to load Case 3 data: ${err.message}</div>`;
    });

  const onTheme = () => {
    drawVizCanvas();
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
