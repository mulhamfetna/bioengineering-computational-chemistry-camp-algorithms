import { getThemePalette } from '../theme.js';

const SCENARIOS = [
  {
    prompt:
      'Scenario 1: You dock Benzamidine into Trypsin with a box shifted 15 Å away from the S1 pocket. Vina outputs Pose #1 = -4.5 kcal/mol. What happened?',
    options: [
      { label: 'Weak binder—Trypsin cannot bind Benzamidine strongly', ok: false },
      { label: 'Search boundary failure: Vina searched only inside the misplaced box and settled in a random surface groove', ok: true },
      { label: 'Raise exhaustiveness to 64 so walkers escape outside the grid box', ok: false },
    ],
    explain:
      'Correct! The grid box is a hard boundary—walkers can never leave it. A negative kcal/mol score outside the true site is meaningless.',
  },
  {
    prompt:
      'Scenario 2: On a 55×55×55 Å blind box, exhaustiveness=1 misses the crystal pocket (11.1 Å RMSD), whereas exhaustiveness=16 finds it (0.37 Å). What if exhaustiveness=16 finds the crystal pose but ranks a decoy #1?',
    options: [
      { label: 'Raise exhaustiveness to 200 to fix the ranking', ok: false },
      { label: 'That is a SCORING failure, not a search failure—more restarts will not change the empirical energy weights', ok: true },
      { label: 'Re-run without hydrogens so Vina runs faster', ok: false },
    ],
    explain:
      'Exactly! Search and scoring are separate problems. Raising exhaustiveness helps locate minima, never re-weight the scoring function.',
  },
  {
    prompt:
      'Scenario 3 (Nanoparticle Docking): A large rigid gold nanoparticle scores -18.5 kcal/mol in Vina while a nanomolar small drug scores -8.2 kcal/mol. Can you claim the nanoparticle binds tighter?',
    options: [
      { label: 'Yes—more negative kcal/mol in Vina always proves stronger thermodynamic ΔG', ok: false },
      { label: 'No—Vina weights were fitted on organic drugs; large rigid surfaces inflate contact counts with zero torsion penalty and ignore corona/electrostatics', ok: true },
      { label: 'Yes, as long as exhaustiveness was set to 32', ok: false },
    ],
    explain:
      'Spot on! Use Vina on nanoparticles only for geometric surface hypotheses—never compare raw kcal/mol magnitudes against organic ligands.',
  },
];

// Smooth 2D energy landscape: x,y in [0, 1]
// Native deep narrow pocket at (0.32, 0.36); broader decoy valley at (0.72, 0.68)
function evalEnergy(x, y, scoringTrap) {
  const nativeDepth = scoringTrap ? 7.8 : 9.4;
  const decoyDepth = scoringTrap ? 8.6 : 6.9;
  const eNative = -nativeDepth * Math.exp(-(((x - 0.32) ** 2 + (y - 0.36) ** 2) / 0.009));
  const eDecoy = -decoyDepth * Math.exp(-(((x - 0.72) ** 2 + (y - 0.68) ** 2) / 0.028));
  const ripple = 0.55 * Math.sin(14 * x) * Math.cos(14 * y);
  const wall = 2.5 * ((x - 0.5) ** 4 + (y - 0.5) ** 4);
  return eNative + eDecoy + ripple + wall;
}

function energyGradient(x, y, scoringTrap) {
  const h = 0.002;
  const gx = (evalEnergy(x + h, y, scoringTrap) - evalEnergy(x - h, y, scoringTrap)) / (2 * h);
  const gy = (evalEnergy(x, y + h, scoringTrap) - evalEnergy(x, y - h, scoringTrap)) / (2 * h);
  return [gx, gy];
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function mountLab2(container) {
  let destroyed = false;
  let data = null;
  let viewer = null;
  let expKey = 'good'; // crystal | good | shifted | blind1 | blind16
  let poseIdx = 0;
  let showBox = true;
  let showCrystal = true;

  // 2D simulator state
  let algo = 'vina'; // vina | ad4 | boltz
  let simEx = 6;
  let simShifted = false;
  let scoringTrap = false;
  let animTimer = null;
  let simAgents = [];
  let simStep = 0;

  let scenarioIdx = 0;
  let score = 0;
  let answered = [false, false, false];

  container.innerHTML = `
    <div class="grid-2">
      <aside class="panel">
        <span class="badge badge-main">Module 1 · Lab 2</span>
        <h2 style="margin:0.55rem 0 0.35rem; font-size:1.22rem;">Docking Box &amp; Scoring Trap</h2>
        <p style="color:var(--text-muted); font-size:0.83rem; margin-top:0;">
          Real <strong>AutoDock Vina v1.2.7</strong> runs on <strong>Trypsin (3PTB) + Benzamidine</strong> paired with a live 2D Search vs. Diffusion simulator.
        </p>

        <div class="control-group">
          <label>1. Real 3D Vina Experiment (3PTB + BEN)</label>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.35rem;">
            <button class="btn btn-primary" data-exp="good" style="font-size:0.75rem;">Pocket Box (ex=8)</button>
            <button class="btn btn-secondary" data-exp="shifted" style="font-size:0.75rem;">Shifted Box Trap</button>
            <button class="btn btn-secondary" data-exp="blind1" style="font-size:0.75rem;">Blind 55Å (ex=1)</button>
            <button class="btn btn-secondary" data-exp="blind16" style="font-size:0.75rem;">Blind 55Å (ex=16)</button>
          </div>
        </div>

        <div class="control-group">
          <label>Ranked Pose Mode <span id="pose-label" style="color:var(--main-teal-text);">#1</span></label>
          <input type="range" id="pose-slider" min="0" max="8" value="0" />
          <div style="display:flex; gap:0.75rem; margin-top:0.45rem; font-size:0.78rem;">
            <label style="display:flex; align-items:center; gap:0.35rem; font-weight:500; cursor:pointer;">
              <input type="checkbox" id="chk-crystal" checked /> Crystal BEN
            </label>
            <label style="display:flex; align-items:center; gap:0.35rem; font-weight:500; cursor:pointer;">
              <input type="checkbox" id="chk-box" checked /> Grid Box
            </label>
          </div>
        </div>

        <div style="border-top:1px solid var(--border-subtle); padding-top:0.8rem; margin-bottom:0.85rem;">
          <div style="font-size:0.84rem; font-weight:700; margin-bottom:0.45rem;">2. Live Search vs. Diffusion Sandbox</div>
          <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:0.3rem; margin-bottom:0.6rem;">
            <button class="btn btn-primary" data-algo="vina" style="font-size:0.72rem; padding:0.4rem;">Vina (ILS)</button>
            <button class="btn btn-secondary" data-algo="ad4" style="font-size:0.72rem; padding:0.4rem; border-color:rgba(139,92,246,0.5);">AD4 (GA)</button>
            <button class="btn btn-secondary" data-algo="boltz" style="font-size:0.72rem; padding:0.4rem;">Boltz-2</button>
          </div>

          <div id="sim-ex-group" class="control-group" style="margin-bottom:0.55rem;">
            <label>Exhaustiveness / Pop <span id="sim-ex-val">6</span></label>
            <input type="range" id="sim-ex" min="1" max="24" value="6" />
          </div>

          <label style="display:flex; align-items:center; gap:0.45rem; font-size:0.78rem; margin-bottom:0.35rem; cursor:pointer;">
            <input type="checkbox" id="sim-shift-box" /> Misplace Search Box (Cuts off Native Well)
          </label>
          <label style="display:flex; align-items:center; gap:0.45rem; font-size:0.78rem; margin-bottom:0.6rem; cursor:pointer;">
            <input type="checkbox" id="sim-score-trap" /> Enable Scoring Error (Decoy &lt; Native)
          </label>

          <button class="btn btn-primary" id="btn-run-sim" style="width:100%;">Run Algorithm Simulation</button>
        </div>

        <div style="border-top:1px solid var(--border-subtle); padding-top:0.8rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
            <span style="font-size:0.82rem; font-weight:700;">Docking &amp; NP Quiz</span>
            <span id="l2-quiz-score" class="badge badge-main">Score: 0 / 3</span>
          </div>
          <p id="l2-quiz-prompt" style="font-size:0.78rem; margin:0.25rem 0 0.5rem;"></p>
          <div id="l2-quiz-options" style="display:flex; flex-direction:column; gap:0.35rem;"></div>
          <p id="l2-quiz-feedback" style="font-size:0.76rem; margin:0.45rem 0 0; min-height:2em;"></p>
          <div style="display:flex; justify-content:space-between; margin-top:0.4rem;">
            <button class="btn btn-secondary" id="l2-prev" style="font-size:0.74rem; padding:0.3rem 0.65rem;">Prev</button>
            <button class="btn btn-secondary" id="l2-next" style="font-size:0.74rem; padding:0.3rem 0.65rem;">Next</button>
          </div>
        </div>
      </aside>

      <section class="stage-col">
        <div id="lab2-viewport" class="viewport-3d" style="height:360px;">
          <div style="padding:1.4rem; color:var(--text-muted);">Loading 3PTB + Benzamidine docking results...</div>
        </div>

        <div class="metric-grid">
          <div class="metric-box">
            <div class="metric-label">Vina Affinity</div>
            <div class="metric-value" id="m2-aff">—</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">RMSD vs Crystal</div>
            <div class="metric-value" id="m2-rmsd">—</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">Box Size</div>
            <div class="metric-value" id="m2-box">—</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">Exhaustiveness</div>
            <div class="metric-value" id="m2-ex">—</div>
          </div>
        </div>

        <div class="panel">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
            <strong id="sim-title" style="font-size:0.88rem; color:var(--bioex-navy);">2D Energy Landscape · Vina (ILS + BFGS)</strong>
            <span id="sim-status" style="font-size:0.78rem; color:var(--main-teal-text); font-weight:600;">Ready</span>
          </div>
          <canvas id="sim-canvas" class="plot-canvas-wide" width="760" height="220"></canvas>
          <div id="lab2-explain" style="margin-top:0.55rem; font-size:0.82rem; color:var(--text-muted);"></div>
        </div>
      </section>
    </div>
  `;

  function activePoseList() {
    if (!data) return [];
    if (expKey === 'good') return data.good_poses;
    if (expKey === 'shifted') return data.shifted_poses;
    if (expKey === 'blind1') return data.blind_ex1_poses;
    return data.blind_ex16_poses;
  }

  function activeBoxMeta() {
    if (!data) return null;
    if (expKey === 'good') return data.meta.good_box;
    if (expKey === 'shifted') return data.meta.shifted_box;
    if (expKey === 'blind1') return data.meta.blind_ex1_box;
    return data.meta.blind_ex16_box;
  }

  function render3D() {
    if (!viewer || !data || destroyed) return;
    viewer.removeAllModels();
    viewer.removeAllShapes();

    const pal = getThemePalette();
    const mRec = viewer.addModel(data.receptor_pdb, 'pdb');
    mRec.setStyle({}, { cartoon: { color: pal.receptorColor, opacity: 0.85 } });
    // Highlight Asp189 S1 anchor residue
    mRec.setStyle({ resi: 189 }, { stick: { color: '#38bdf8', radius: 0.22 } });

    if (showCrystal) {
      const mCrys = viewer.addModel(data.crystal_ligand_pdb, 'pdb');
      mCrys.setStyle({}, { stick: { color: '#10b981', radius: 0.26 } });
    }

    const poses = activePoseList();
    const clampedIdx = Math.min(poseIdx, Math.max(0, poses.length - 1));
    const pose = poses[clampedIdx];
    const box = activeBoxMeta();

    if (pose) {
      const mPose = viewer.addModel(pose.pdb, 'pdb');
      const goodHit = pose.rmsd_vs_crystal <= 2.0;
      mPose.setStyle({}, { stick: { color: goodHit ? '#f59e0b' : '#f43f5e', radius: 0.22 } });
      container.querySelector('#m2-aff').textContent = `${pose.affinity_kcal.toFixed(2)} kcal/mol`;
      const rmsdEl = container.querySelector('#m2-rmsd');
      rmsdEl.textContent = `${pose.rmsd_vs_crystal.toFixed(2)} Å`;
      rmsdEl.style.color = goodHit ? 'var(--ok-emerald)' : 'var(--danger-rose)';
    }

    if (box) {
      container.querySelector('#m2-box').textContent = `${box.size[0]}³ Å³`;
      container.querySelector('#m2-ex').textContent = String(box.exhaustiveness);
      if (showBox) {
        viewer.addBox({
          center: { x: box.center[0], y: box.center[1], z: box.center[2] },
          dimensions: { w: box.size[0], h: box.size[1], d: box.size[2] },
          color: expKey === 'shifted' ? '#e11d48' : '#288888',
          wireframe: true,
        });
      }
    }

    if (expKey === 'shifted' || expKey === 'blind1') {
      viewer.zoomTo();
      viewer.zoom(0.85);
    } else {
      viewer.zoomTo({ resi: 189 }, 400);
      viewer.zoom(0.8);
    }
    viewer.render();
  }

  function buildLandscapeBg() {
    const pal = getThemePalette();
    const w = 760;
    const h = 220;
    bgCanvas = document.createElement('canvas');
    bgCanvas.width = w;
    bgCanvas.height = h;
    const bctx = bgCanvas.getContext('2d');
    const img = bctx.createImageData(w, h);
    for (let py = 0; py < h; py++) {
      const y = py / (h - 1);
      for (let px = 0; px < w; px++) {
        const x = px / (w - 1);
        const e = evalEnergy(x, y, scoringTrap);
        const norm = clamp((-e + 0.5) / 10.5, 0, 1);
        const idx = (py * w + px) * 4;
        if (pal.dark) {
          img.data[idx] = Math.round(11 + 28 * norm);
          img.data[idx + 1] = Math.round(20 + 145 * Math.pow(norm, 1.3));
          img.data[idx + 2] = Math.round(38 + 135 * norm);
        } else {
          // Crisp BioEx light ice -> deep teal valley contour
          img.data[idx] = Math.round(241 - 195 * Math.pow(norm, 1.1));
          img.data[idx + 1] = Math.round(245 - 105 * Math.pow(norm, 1.2));
          img.data[idx + 2] = Math.round(249 - 105 * Math.pow(norm, 1.2));
        }
        img.data[idx + 3] = 255;
      }
    }
    bctx.putImageData(img, 0, 0);
  }

  function getBoxBounds() {
    if (algo === 'boltz') return null;
    if (simShifted) return { x0: 0.48, x1: 0.96, y0: 0.12, y1: 0.94 };
    return { x0: 0.08, x1: 0.92, y0: 0.08, y1: 0.92 };
  }

  let bgCanvas = null;
  function drawSimCanvas() {
    const pal = getThemePalette();
    const canvas = container.querySelector('#sim-canvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    if (!bgCanvas) buildLandscapeBg();
    ctx.drawImage(bgCanvas, 0, 0);

    const drawMarker = (fx, fy, label, col) => {
      const cx = fx * w;
      const cy = fy * h;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = 'bold 11.5px Inter, sans-serif';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = pal.dark ? 'rgba(8, 14, 25, 0.86)' : 'rgba(255, 255, 255, 0.9)';
      ctx.fillRect(cx + 12, cy - 10, tw + 10, 19);
      ctx.fillStyle = col;
      ctx.fillText(label, cx + 17, cy + 4);
    };
    drawMarker(0.32, 0.36, scoringTrap ? 'Native (-7.8)' : 'Native (-9.4)', pal.emerald);
    drawMarker(0.72, 0.68, scoringTrap ? 'Decoy (-8.6 BUG!)' : 'Decoy (-6.9)', scoringTrap ? pal.rose : pal.amber);

    const box = getBoxBounds();
    if (box) {
      ctx.save();
      ctx.strokeStyle = simShifted ? pal.rose : pal.teal;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.strokeRect(box.x0 * w, box.y0 * h, (box.x1 - box.x0) * w, (box.y1 - box.y0) * h);
      ctx.fillStyle = simShifted ? pal.rose : pal.teal;
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(simShifted ? 'Misplaced Grid Box' : 'Search Grid Box', box.x0 * w + 6, box.y0 * h + 14);
      ctx.restore();
    }

    // Draw trails & dots
    simAgents.forEach((ag) => {
      if (ag.trail && ag.trail.length > 1) {
        ctx.strokeStyle = ag.color;
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.moveTo(ag.trail[0][0] * w, ag.trail[0][1] * h);
        for (let k = 1; k < ag.trail.length; k++) {
          ctx.lineTo(ag.trail[k][0] * w, ag.trail[k][1] * h);
        }
        ctx.stroke();
        ctx.globalAlpha = 1.0;
      }
      ctx.fillStyle = ag.color;
      ctx.beginPath();
      ctx.arc(ag.x * w, ag.y * h, ag.isBest ? 6 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (ag.isBest) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });
  }

  function startSimulation() {
    if (animTimer) {
      clearInterval(animTimer);
      animTimer = null;
    }
    simStep = 0;
    const box = getBoxBounds() || { x0: 0.05, x1: 0.95, y0: 0.05, y1: 0.95 };
    const randInBox = () => [
      box.x0 + Math.random() * (box.x1 - box.x0),
      box.y0 + Math.random() * (box.y1 - box.y0),
    ];

    simAgents = [];
    if (algo === 'boltz') {
      // Diffusion cloud starting across whole space, denoising straight into joint complex
      for (let i = 0; i < 24; i++) {
        const x = 0.06 + Math.random() * 0.88;
        const y = 0.06 + Math.random() * 0.88;
        simAgents.push({ x, y, trail: [[x, y]], color: '#c4b5fd', e: evalEnergy(x, y, false) });
      }
    } else if (algo === 'ad4') {
      const pop = Math.max(6, simEx * 2);
      for (let i = 0; i < pop; i++) {
        const [x, y] = randInBox();
        simAgents.push({ x, y, trail: [[x, y]], color: '#a78bfa', e: evalEnergy(x, y, scoringTrap) });
      }
    } else {
      for (let i = 0; i < simEx; i++) {
        const [x, y] = randInBox();
        simAgents.push({ x, y, trail: [[x, y]], color: '#fbbf24', e: evalEnergy(x, y, scoringTrap) });
      }
    }

    const maxSteps = 45;
    const statusEl = container.querySelector('#sim-status');
    const explainEl = container.querySelector('#lab2-explain');

    animTimer = setInterval(() => {
      if (destroyed) {
        clearInterval(animTimer);
        return;
      }
      simStep += 1;
      if (algo === 'vina') {
        simAgents.forEach((ag) => {
          // Local BFGS-like descent steps + occasional random perturbation
          if (simStep % 14 === 0 && simStep < 34) {
            const kickX = clamp(ag.x + (Math.random() - 0.5) * 0.25, box.x0, box.x1);
            const kickY = clamp(ag.y + (Math.random() - 0.5) * 0.25, box.y0, box.y1);
            // Descend briefly from kick
            let tx = kickX, ty = kickY;
            for (let s = 0; s < 5; s++) {
              const [gx, gy] = energyGradient(tx, ty, scoringTrap);
              tx = clamp(tx - 0.0028 * gx, box.x0, box.x1);
              ty = clamp(ty - 0.0028 * gy, box.y0, box.y1);
            }
            if (evalEnergy(tx, ty, scoringTrap) < ag.e) {
              ag.x = tx;
              ag.y = ty;
            }
          } else {
            const [gx, gy] = energyGradient(ag.x, ag.y, scoringTrap);
            ag.x = clamp(ag.x - 0.0026 * gx, box.x0, box.x1);
            ag.y = clamp(ag.y - 0.0026 * gy, box.y0, box.y1);
          }
          ag.e = evalEnergy(ag.x, ag.y, scoringTrap);
          ag.trail.push([ag.x, ag.y]);
        });
      } else if (algo === 'ad4') {
        // Genetic tournament selection + crossover + Lamarckian local refinement
        simAgents.sort((a, b) => a.e - b.e);
        const half = Math.max(2, Math.floor(simAgents.length / 2));
        for (let i = half; i < simAgents.length; i++) {
          const p1 = simAgents[Math.floor(Math.random() * half)];
          const p2 = simAgents[Math.floor(Math.random() * half)];
          let cx = clamp(0.5 * (p1.x + p2.x) + (Math.random() - 0.5) * 0.08, box.x0, box.x1);
          let cy = clamp(0.5 * (p1.y + p2.y) + (Math.random() - 0.5) * 0.08, box.y0, box.y1);
          // Lamarckian local search written back to child
          const [gx, gy] = energyGradient(cx, cy, scoringTrap);
          cx = clamp(cx - 0.0025 * gx, box.x0, box.x1);
          cy = clamp(cy - 0.0025 * gy, box.y0, box.y1);
          simAgents[i].x = cx;
          simAgents[i].y = cy;
          simAgents[i].e = evalEnergy(cx, cy, scoringTrap);
          simAgents[i].trail.push([cx, cy]);
        }
      } else {
        // Boltz-2 diffusion denoising toward learned complex (ignores grid box!)
        const t = simStep / maxSteps;
        const noiseScale = 0.035 * (1 - t);
        simAgents.forEach((ag) => {
          ag.x = clamp(ag.x + 0.11 * (0.32 - ag.x) + (Math.random() - 0.5) * noiseScale, 0.02, 0.98);
          ag.y = clamp(ag.y + 0.11 * (0.36 - ag.y) + (Math.random() - 0.5) * noiseScale, 0.02, 0.98);
          ag.e = evalEnergy(ag.x, ag.y, false);
          ag.trail.push([ag.x, ag.y]);
        });
      }

      simAgents.forEach((ag) => (ag.isBest = false));
      const best = simAgents.reduce((acc, cur) => (cur.e < acc.e ? cur : acc), simAgents[0]);
      if (best) best.isBest = true;

      drawSimCanvas();

      if (simStep >= maxSteps) {
        clearInterval(animTimer);
        animTimer = null;
        if (algo === 'boltz') {
          statusEl.textContent = 'Denoised directly into joint complex (no box)';
          explainEl.innerHTML =
            '<strong>Boltz-2 Co-folding:</strong> Does not walk around a fixed receptor box—starts from noisy coordinates and denoises protein+ligand jointly. Confidence ≠ Vina kcal/mol!';
        } else {
          const hitNative = Math.hypot(best.x - 0.32, best.y - 0.36) < 0.12;
          const hitDecoy = Math.hypot(best.x - 0.72, best.y - 0.68) < 0.15;
          if (simShifted) {
            statusEl.textContent = 'Missed Native Well (Box Trap!)';
            explainEl.innerHTML =
              '<strong style="color:#fda4af;">Search Boundary Failure:</strong> Walkers converged cleanly onto the decoy because the native minimum lay outside the box.';
          } else if (hitDecoy && scoringTrap) {
            statusEl.textContent = 'Search found Native, Scoring ranked Decoy #1!';
            explainEl.innerHTML =
              '<strong style="color:#fda4af;">Scoring Failure Demonstrated:</strong> At least one walker landed in the true Native well, yet the biased score crowned the Decoy #1. More exhaustiveness cannot fix bad weights!';
          } else if (hitNative) {
            statusEl.textContent = `Winner: Native Well (${best.e.toFixed(1)})`;
            explainEl.innerHTML =
              '<strong>Search Succeeded:</strong> Increasing <code>exhaustiveness</code> raises the odds at least one independent restart hits the narrow true pocket.';
          } else {
            statusEl.textContent = 'Trapped in Decoy (Low Exhaustiveness)';
            explainEl.innerHTML =
              '<strong>Search Missed Native Well:</strong> With too few walkers, stochastic restarts happened to settle in the wider decoy basin. Raise <code>exhaustiveness</code> and re-run!';
          }
        }
      } else {
        statusEl.textContent = `Step ${simStep}/${maxSteps}...`;
      }
    }, 55);
  }

  function updateQuiz() {
    const sc = SCENARIOS[scenarioIdx];
    container.querySelector('#l2-quiz-score').textContent = `Score: ${score} / ${SCENARIOS.length}`;
    container.querySelector('#l2-quiz-prompt').textContent = sc.prompt;
    const optsEl = container.querySelector('#l2-quiz-options');
    const fbEl = container.querySelector('#l2-quiz-feedback');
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
          container.querySelector('#l2-quiz-score').textContent = `Score: ${score} / ${SCENARIOS.length}`;
        } else {
          btn.style.borderColor = 'var(--danger-rose)';
          btn.style.background = 'rgba(244,63,94,0.14)';
          fbEl.style.color = 'var(--danger-rose)';
          fbEl.textContent = 'Not quite—separate Search vs. Scoring vs. Empirical Bias and try again.';
        }
      });
      optsEl.appendChild(btn);
    });
  }

  function syncButtons() {
    container.querySelectorAll('[data-exp]').forEach((b) => {
      b.className = `btn ${b.dataset.exp === expKey ? 'btn-primary' : 'btn-secondary'}`;
    });
    container.querySelectorAll('[data-algo]').forEach((b) => {
      b.className = `btn ${b.dataset.algo === algo ? 'btn-primary' : 'btn-secondary'}`;
    });
    const exGroup = container.querySelector('#sim-ex-group');
    exGroup.style.opacity = algo === 'boltz' ? '0.4' : '1';
    const titles = {
      vina: '2D Energy Landscape · Vina (ILS + BFGS)',
      ad4: '2D Energy Landscape · AutoDock 4 (Lamarckian GA · Further Reading)',
      boltz: '2D Generative Denoising · Boltz-2 (No Grid Box)',
    };
    container.querySelector('#sim-title').textContent = titles[algo];
  }

  container.querySelectorAll('[data-exp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      expKey = btn.dataset.exp;
      poseIdx = 0;
      container.querySelector('#pose-slider').value = '0';
      container.querySelector('#pose-label').textContent = '#1';
      syncButtons();
      render3D();
    });
  });

  container.querySelector('#pose-slider').addEventListener('input', (e) => {
    poseIdx = Number(e.target.value);
    container.querySelector('#pose-label').textContent = `#${poseIdx + 1}`;
    render3D();
  });

  container.querySelector('#chk-crystal').addEventListener('change', (e) => {
    showCrystal = e.target.checked;
    render3D();
  });
  container.querySelector('#chk-box').addEventListener('change', (e) => {
    showBox = e.target.checked;
    render3D();
  });

  container.querySelectorAll('[data-algo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      algo = btn.dataset.algo;
      syncButtons();
      startSimulation();
    });
  });

  container.querySelector('#sim-ex').addEventListener('input', (e) => {
    simEx = Number(e.target.value);
    container.querySelector('#sim-ex-val').textContent = String(simEx);
  });

  container.querySelector('#sim-shift-box').addEventListener('change', (e) => {
    simShifted = e.target.checked;
    drawSimCanvas();
  });

  container.querySelector('#sim-score-trap').addEventListener('change', (e) => {
    scoringTrap = e.target.checked;
    bgCanvas = null;
    drawSimCanvas();
  });

  container.querySelector('#btn-run-sim').addEventListener('click', startSimulation);
  container.querySelector('#l2-prev').addEventListener('click', () => {
    scenarioIdx = (scenarioIdx - 1 + SCENARIOS.length) % SCENARIOS.length;
    updateQuiz();
  });
  container.querySelector('#l2-next').addEventListener('click', () => {
    scenarioIdx = (scenarioIdx + 1) % SCENARIOS.length;
    updateQuiz();
  });

  updateQuiz();
  syncButtons();
  drawSimCanvas();

  fetch('./data/case2_docking.json')
    .then((r) => r.json())
    .then((json) => {
      if (destroyed) return;
      data = json;
      const vp = container.querySelector('#lab2-viewport');
      vp.innerHTML = '';
      viewer = window.$3Dmol.createViewer(vp, { backgroundColor: getThemePalette().bg3d });
      render3D();
      startSimulation();
    })
    .catch((err) => {
      container.querySelector('#lab2-viewport').innerHTML = `<div style="padding:1.4rem; color:var(--danger-rose);">Failed to load Case 2 data: ${err.message}</div>`;
    });

  const onTheme = () => {
    bgCanvas = null;
    drawSimCanvas();
    if (viewer) {
      viewer.setBackgroundColor(getThemePalette().bg3d);
      render3D();
    }
  };
  window.addEventListener('bioex-theme-change', onTheme);

  return () => {
    destroyed = true;
    window.removeEventListener('bioex-theme-change', onTheme);
    if (animTimer) clearInterval(animTimer);
    viewer = null;
  };
}
