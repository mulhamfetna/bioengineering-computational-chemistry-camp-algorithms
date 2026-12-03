import * as THREE from 'three';
import { OrbitControls } from 'three/controls/OrbitControls.js';
import { getThemePalette } from '../theme.js';

const SCENARIOS = [
  {
    prompt:
      'Scenario 1: You open your GROMACS trajectory movie and your ligand suddenly teleports to the opposite corner while protein bonds stretch across the screen. Did your protein explode?',
    options: [
      { label: 'Yes—restart the simulation with a smaller time step', ok: false },
      { label: 'No—it is just Periodic Boundary Condition (PBC) wrapping; fix visuals with gmx trjconv -pbc mol -center', ok: true },
      { label: 'Switch coulombtype from PME to cutoff', ok: false },
    ],
    explain:
      'Correct! Raw trajectories wrap coordinates modulo the periodic box. Running trjconv -pbc mol -center makes molecules visually whole again.',
  },
  {
    prompt:
      'Scenario 2: Right after starting NVT at Δt = 2 fs, GROMACS crashes with "LINCS warnings: relative constraint deviation after LINCS". What is the real culprit?',
    options: [
      { label: 'A bug in the LINCS algorithm—disable constraints and keep Δt = 2 fs', ok: false },
      { label: 'Unresolved clashes from poor minimization or too large a time step (Δt) pushing atoms violently', ok: true },
      { label: 'PME grid spacing was too accurate', ok: false },
    ],
    explain:
      'Spot on! LINCS warnings are the messenger, not the disease. Re-minimize with Steepest Descent or start gently at Δt = 1 fs. Disabling constraints at 2 fs makes H-bonds explode faster!',
  },
  {
    prompt:
      'Scenario 3: Why does GROMACS default to PME instead of a simple 1.0 nm cutoff for electrostatics?',
    options: [
      { label: 'Coulomb force (1/r) is long-range—hard truncation creates fake energy kicks when charges cross 1.0 nm', ok: true },
      { label: 'Simple cutoffs only work on water molecules, not proteins', ok: false },
      { label: 'PME turns off van der Waals forces completely', ok: false },
    ],
    explain:
      'Exactly! PME splits electrostatics into a fast short-range direct sum + smooth long-range FFT grid sum across periodic images.',
  },
];

export function mountLab4(container) {
  let destroyed = false;
  let gmxData = null;
  let mode = 'pbc'; // pbc | em | integrator
  let showGhosts = true;
  let unwrapPbc = false;
  let showCutoffPme = true;
  let dtFs = 1.5;
  let lincsOn = true;
  let emRunning = false;

  let scenarioIdx = 0;
  let score = 0;
  let answered = [false, false, false];

  container.innerHTML = `
    <div class="grid-2">
      <aside class="panel">
        <span class="badge badge-main">Module 2 · Lab 4</span>
        <h2 style="margin:0.55rem 0 0.35rem; font-size:1.22rem;">PBC Box, Minimization &amp; Integrator Explosion</h2>
        <p style="color:var(--text-muted); font-size:0.83rem; margin-top:0;">
          Interactive 3D physics sandbox + real <strong>GROMACS 2025.4</strong> (<code>1L2Y</code>) outputs.
        </p>

        <div class="control-group">
          <label>1. Choose Simulation Sandbox</label>
          <div style="display:grid; grid-template-columns:1fr; gap:0.35rem;">
            <button class="btn btn-primary" data-m="pbc" style="font-size:0.78rem;">A. Pac-Man PBC Box, Cutoffs &amp; PME</button>
            <button class="btn btn-secondary" data-m="em" style="font-size:0.78rem;">B. Energy Minimization (Steepest Descent)</button>
            <button class="btn btn-secondary" data-m="integrator" style="font-size:0.78rem;">C. Leap-Frog Δt Explosion &amp; LINCS</button>
          </div>
        </div>

        <div id="ctrl-pbc" style="padding:0.65rem; background:var(--bg-card); border-radius:8px; margin-bottom:0.7rem;">
          <label class="chk-row">
            <input type="checkbox" id="chk-unwrap" />
            <span>Apply <code>trjconv -pbc mol</code> (Fix broken chains!)</span>
          </label>
          <label class="chk-row">
            <input type="checkbox" id="chk-ghosts" checked />
            <span>Show Periodic Image Ghosts (PBC Tiles)</span>
          </label>
          <label class="chk-row" style="margin-bottom:0;">
            <input type="checkbox" id="chk-cutoff" checked />
            <span>Show Verlet Cutoff Sphere &amp; PME Grid</span>
          </label>
        </div>

        <div id="ctrl-em" style="display:none; padding:0.65rem; background:var(--bg-card); border-radius:8px; margin-bottom:0.7rem;">
          <p style="font-size:0.77rem; color:var(--text-muted); margin:0 0 0.45rem;">
            Overlapping atoms start with huge repulsive red force vectors. Click below to relax downhill along <code>-∇V</code>!
          </p>
          <div style="display:flex; gap:0.4rem;">
            <button class="btn btn-primary" id="btn-em-run" style="flex:1; font-size:0.75rem;">Run Steepest Descent</button>
            <button class="btn btn-secondary" id="btn-em-reset" style="font-size:0.75rem;">Reset Clash</button>
          </div>
        </div>

        <div id="ctrl-int" style="display:none; padding:0.65rem; background:var(--bg-card); border-radius:8px; margin-bottom:0.7rem;">
          <div class="control-group" style="margin-bottom:0.5rem;">
            <label>Time Step (Δt) <span id="dt-label" style="color:var(--main-teal-text);">1.5 fs</span></label>
            <input type="range" id="dt-slider" min="0.5" max="5.0" step="0.5" value="1.5" />
          </div>
          <label class="chk-row" style="margin-bottom:0.5rem;">
            <input type="checkbox" id="chk-lincs" checked />
            <span>Enable <code>LINCS</code> (<code>constraints = h-bonds</code>)</span>
          </label>
          <button class="btn btn-secondary" id="btn-int-reset" style="width:100%; font-size:0.75rem;">Reset / Re-cool Molecule</button>
        </div>

        <div style="border-top:1px solid var(--border-subtle); padding-top:0.8rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
            <span style="font-size:0.82rem; font-weight:700;">MD Engine Quiz</span>
            <span id="l4-quiz-score" class="badge badge-main">Score: 0 / 3</span>
          </div>
          <p id="l4-quiz-prompt" style="font-size:0.78rem; margin:0.25rem 0 0.5rem;"></p>
          <div id="l4-quiz-options" style="display:flex; flex-direction:column; gap:0.35rem;"></div>
          <p id="l4-quiz-feedback" style="font-size:0.76rem; margin:0.45rem 0 0; min-height:2em;"></p>
          <div style="display:flex; justify-content:space-between; margin-top:0.4rem;">
            <button class="btn btn-secondary" id="l4-prev" style="font-size:0.74rem; padding:0.3rem 0.65rem;">Prev</button>
            <button class="btn btn-secondary" id="l4-next" style="font-size:0.74rem; padding:0.3rem 0.65rem;">Next</button>
          </div>
        </div>
      </aside>

      <section class="stage-col">
        <div id="lab4-viewport" class="viewport-3d" style="height:360px;"></div>

        <div class="metric-grid">
          <div class="metric-box">
            <div class="metric-label">Algorithm</div>
            <div class="metric-value" id="m4-algo" style="font-size:0.88rem;">PBC + Verlet + PME</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">Status / Stability</div>
            <div class="metric-value" id="m4-status" style="font-size:0.88rem; color:var(--ok-emerald);">Stable</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">Energy / Force</div>
            <div class="metric-value" id="m4-energy">—</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">Real GMX 1L2Y</div>
            <div class="metric-value" id="m4-gmx" style="font-size:0.84rem;">dt=2fs OK / 6fs Crash</div>
          </div>
        </div>

        <div class="panel">
          <strong id="plot4-title" style="font-size:0.88rem; color:var(--bioex-navy); display:block; margin-bottom:0.35rem;">Real-Time Energy &amp; GROMACS Verification Plot</strong>
          <canvas id="plot4-canvas" width="760" height="170" class="plot-canvas-wide"></canvas>
          <div id="lab4-explain" style="margin-top:0.5rem; font-size:0.82rem; color:var(--text-muted);"></div>
        </div>
      </section>
    </div>
  `;

  // Setup Three.js scene
  const vp = container.querySelector('#lab4-viewport');
  const width = vp.clientWidth || 760;
  const height = vp.clientHeight || 360;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(getThemePalette().bg3d);
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 200);
  camera.position.set(11, 8, 14);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  vp.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;

  scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const dirLight = new THREE.DirectionalLight(0xffffff, 0.9);
  dirLight.position.set(10, 15, 10);
  scene.add(dirLight);

  // Groups for each mode
  const pbcGroup = new THREE.Group();
  const emGroup = new THREE.Group();
  const intGroup = new THREE.Group();
  scene.add(pbcGroup, emGroup, intGroup);

  // --- Mode A: PBC Objects ---
  const BOX_L = 8.0;
  const boxWire = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(BOX_L, BOX_L, BOX_L)),
    new THREE.LineBasicMaterial({ color: 0x14b8a6 })
  );
  pbcGroup.add(boxWire);

  const cutoffSphere = new THREE.Mesh(
    new THREE.SphereGeometry(2.7, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.28 })
  );
  pbcGroup.add(cutoffSphere);

  const pmeGrid = new THREE.GridHelper(BOX_L, 8, 0x8b5cf6, 0x334155);
  pmeGrid.position.y = -BOX_L / 2;
  pbcGroup.add(pmeGrid);

  const CHAIN_N = 6;
  const chainMeshes = [];
  const ghostMeshes = [];
  const bondLines = [];
  const sphereGeo = new THREE.SphereGeometry(0.42, 18, 14);
  for (let i = 0; i < CHAIN_N; i++) {
    const mat = new THREE.MeshStandardMaterial({ color: i === 0 ? 0xf59e0b : 0x14b8a6, roughness: 0.35 });
    const m = new THREE.Mesh(sphereGeo, mat);
    pbcGroup.add(m);
    chainMeshes.push(m);
    const gmat = new THREE.MeshStandardMaterial({ color: 0x64748b, transparent: true, opacity: 0.35 });
    const g = new THREE.Mesh(sphereGeo, gmat);
    pbcGroup.add(g);
    ghostMeshes.push(g);
  }
  for (let i = 0; i < CHAIN_N - 1; i++) {
    const geom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(geom, new THREE.LineBasicMaterial({ color: 0xe2e8f0 }));
    pbcGroup.add(line);
    bondLines.push(line);
  }

  let pbcTime = 0;
  function wrapCoord(v) {
    return ((((v + BOX_L / 2) % BOX_L) + BOX_L) % BOX_L) - BOX_L / 2;
  }

  // --- Mode B: Steepest Descent Clash Reliever ---
  const emAtoms = [];
  const emMeshes = [];
  const emArrows = [];
  const EM_N = 8;
  function resetEmState() {
    emRunning = false;
    emAtoms.length = 0;
    // Two heavily clashing clusters
    const init = [
      [-0.7, 0.2, 0.0],
      [-0.2, 0.7, 0.2],
      [0.1, -0.2, 0.1],
      [-0.4, -0.5, -0.3],
      [0.3, 0.1, -0.1],
      [0.6, 0.5, 0.2],
      [0.2, -0.4, 0.3],
      [-0.1, 0.1, -0.4],
    ];
    init.forEach((p, idx) => {
      emAtoms.push({ pos: new THREE.Vector3(...p), force: new THREE.Vector3(), group: idx < 4 ? 0 : 1 });
    });
  }
  for (let i = 0; i < EM_N; i++) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 20, 16),
      new THREE.MeshStandardMaterial({ color: i < 4 ? 0x14b8a6 : 0xf59e0b, roughness: 0.3 })
    );
    emGroup.add(m);
    emMeshes.push(m);
    const arrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 1, 0xf43f5e);
    emGroup.add(arrow);
    emArrows.push(arrow);
  }
  resetEmState();

  // --- Mode C: Leap-Frog Integrator & LINCS ---
  // 3 atoms: Heavy-Heavy-Light (C1 - C2 - H3)
  const intState = {
    atoms: [],
    energyHist: [],
    exploded: false,
  };
  const intMeshes = [];
  const intBonds = [];
  const intSpecs = [
    { mass: 12.0, r: 0.65, col: 0x38bdf8 },
    { mass: 12.0, r: 0.65, col: 0x14b8a6 },
    { mass: 1.0, r: 0.38, col: 0xfef08a }, // Fast light hydrogen!
  ];
  intSpecs.forEach((sp) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(sp.r, 20, 16), new THREE.MeshStandardMaterial({ color: sp.col }));
    intGroup.add(m);
    intMeshes.push(m);
  });
  for (let i = 0; i < 2; i++) {
    const geom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(geom, new THREE.LineBasicMaterial({ color: 0x94a3b8 }));
    intGroup.add(line);
    intBonds.push(line);
  }

  function resetIntState() {
    intState.exploded = false;
    intState.energyHist = [];
    intState.atoms = [
      { pos: new THREE.Vector3(-2.1, 0.0, 0.0), vel: new THREE.Vector3(0.05, 0.02, 0.0), mass: 12.0 },
      { pos: new THREE.Vector3(0.0, 0.0, 0.0), vel: new THREE.Vector3(-0.02, -0.02, 0.01), mass: 12.0 },
      { pos: new THREE.Vector3(1.4, 0.25, 0.0), vel: new THREE.Vector3(0.18, 0.35, -0.1), mass: 1.0 },
    ];
  }
  resetIntState();

  function stepIntegrator() {
    if (intState.exploded) return;
    const h = dtFs * 0.028; // Scaled internal units tuned so: LINCS OFF explodes >= 2.0 fs, LINCS ON stable <= 3.5 fs & explodes >= 4.0 fs
    const a = intState.atoms;
    const kCC = 2150.0, rCC = 2.1;
    const kCH = 1550.0, rCH = 1.4; // Fast C-H bond frequency!

    const calcForce = () => {
      const f = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      // Bond 0-1 (C-C)
      const d01 = new THREE.Vector3().subVectors(a[1].pos, a[0].pos);
      const len01 = Math.max(1e-4, d01.length());
      const f01 = d01.multiplyScalar((kCC * (len01 - rCC)) / len01);
      f[0].add(f01);
      f[1].sub(f01);
      // Bond 1-2 (C-H) unless frozen by LINCS
      if (!lincsOn) {
        const d12 = new THREE.Vector3().subVectors(a[2].pos, a[1].pos);
        const len12 = Math.max(1e-4, d12.length());
        const f12 = d12.multiplyScalar((kCH * (len12 - rCH)) / len12);
        f[1].add(f12);
        f[2].sub(f12);
      }
      // Harmonic anchor to keep COM gently near origin
      f[0].addScaledVector(a[0].pos, -0.5);
      f[1].addScaledVector(a[1].pos, -0.5);
      return f;
    };

    // Velocity Verlet / Leap-frog step
    const f0 = calcForce();
    for (let i = 0; i < 3; i++) {
      a[i].vel.addScaledVector(f0[i], (0.5 * h) / a[i].mass);
      a[i].pos.addScaledVector(a[i].vel, h);
    }

    // Apply LINCS projection on C-H bond (1-2) if enabled
    if (lincsOn) {
      const diff = new THREE.Vector3().subVectors(a[2].pos, a[1].pos);
      const dist = Math.max(1e-5, diff.length());
      const corr = (dist - rCH) / dist;
      const w1 = 1 / a[1].mass, w2 = 1 / a[2].mass;
      const invSum = 1 / (w1 + w2);
      const oldP1 = a[1].pos.clone(), oldP2 = a[2].pos.clone();
      a[1].pos.addScaledVector(diff, corr * w1 * invSum);
      a[2].pos.addScaledVector(diff, -corr * w2 * invSum);
      a[1].vel.addScaledVector(new THREE.Vector3().subVectors(a[1].pos, oldP1), 1 / h);
      a[2].vel.addScaledVector(new THREE.Vector3().subVectors(a[2].pos, oldP2), 1 / h);
    }

    const f1 = calcForce();
    for (let i = 0; i < 3; i++) {
      a[i].vel.addScaledVector(f1[i], (0.5 * h) / a[i].mass);
    }

    // Total mechanical energy
    const len01 = a[0].pos.distanceTo(a[1].pos);
    const len12 = a[1].pos.distanceTo(a[2].pos);
    let pot = 0.5 * kCC * (len01 - rCC) ** 2 + (lincsOn ? 0 : 0.5 * kCH * (len12 - rCH) ** 2);
    let kin = 0;
    for (let i = 0; i < 3; i++) kin += 0.5 * a[i].mass * a[i].vel.lengthSq();
    const totalE = pot + kin;
    if (!Number.isFinite(totalE) || totalE > 150 || len12 > 8) {
      intState.exploded = true;
    }
    intState.energyHist.push(Math.min(160, totalE));
    if (intState.energyHist.length > 140) intState.energyHist.shift();
  }

  function stepEm() {
    let totalE = 0;
    let maxF = 0;
    const sigma = 1.45;
    emAtoms.forEach((a) => a.force.set(0, 0, 0));
    for (let i = 0; i < EM_N; i++) {
      for (let j = i + 1; j < EM_N; j++) {
        const dVec = new THREE.Vector3().subVectors(emAtoms[i].pos, emAtoms[j].pos);
        const r = Math.max(0.45, dVec.length());
        // Repulsive clash potential + gentle harmonic binding around sigma
        const rep = r < sigma ? 14.0 * (sigma - r) : 0;
        const att = -0.35 * (r - sigma);
        const fMag = rep + att;
        totalE += r < sigma ? 7.0 * (sigma - r) ** 2 : 0.175 * (r - sigma) ** 2;
        const fVec = dVec.normalize().multiplyScalar(fMag);
        emAtoms[i].force.add(fVec);
        emAtoms[j].force.sub(fVec);
      }
    }
    emAtoms.forEach((a) => {
      const fl = a.force.length();
      if (fl > maxF) maxF = fl;
      if (emRunning) {
        const step = Math.min(0.06, 0.012 * fl);
        if (fl > 1e-4) a.pos.addScaledVector(a.force.clone().normalize(), step);
      }
    });
    return { totalE, maxF };
  }

  function drawPlot() {
    const pal = getThemePalette();
    const canvas = container.querySelector('#plot4-canvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.fillStyle = pal.bgCanvas;
    ctx.fillRect(0, 0, w, h);

    const drawSeries = (xs, ys, col, label, yLabel, minSpan = 1e-4) => {
      if (!ys.length) return;
      const padL = 80, padR = 20, padT = 32, padB = 26;
      const pw = w - padL - padR, ph = h - padT - padB;
      ctx.strokeStyle = pal.axis;
      ctx.strokeRect(padL, padT, pw, ph);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      const rawSpan = maxY - minY;
      const span = Math.max(minSpan, rawSpan);
      const lo = rawSpan < minSpan ? (minY + maxY - span) * 0.5 : minY;

      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, padT, pw, ph);
      ctx.clip();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ys.forEach((y, i) => {
        const px = padL + (i / Math.max(1, ys.length - 1)) * pw;
        const py = padT + ph - ((y - lo) / span) * ph;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = pal.text;
      ctx.font = 'bold 11.5px Inter, sans-serif';
      ctx.fillText(label, padL, 19);
      ctx.save();
      ctx.translate(16, padT + ph / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = pal.muted;
      ctx.font = '10px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(yLabel, 0, 0);
      ctx.restore();
      ctx.fillStyle = pal.muted;
      ctx.font = '10px Inter, sans-serif';
      ctx.textAlign = 'right';
      const loStr = Math.abs(lo) >= 1000 ? `${(lo / 1000).toFixed(0)}k` : lo.toFixed(1);
      ctx.fillText(loStr, padL - 8, padT + ph);
      ctx.textAlign = 'left';
    };

    if (mode === 'pbc') {
      if (gmxData) {
        drawSeries(
          gmxData.rmsd.time_ps,
          gmxData.rmsd.nm,
          pal.teal,
          'Real GROMACS 1L2Y Backbone RMSD (nm) after trjconv -pbc mol -center',
          'RMSD'
        );
      }
    } else if (mode === 'em') {
      if (gmxData) {
        drawSeries(
          gmxData.em.step,
          gmxData.em.potential_kj,
          pal.amber,
          'Real GROMACS 1L2Y Steepest Descent Potential Energy (kJ/mol)',
          'V(r)'
        );
      }
    } else {
      const col = intState.exploded ? pal.rose : pal.emerald;
      drawSeries(
        intState.energyHist.map((_, i) => i),
        intState.energyHist,
        col,
        intState.exploded
          ? `EXPLODED at Δt = ${dtFs} fs! (Atoms jumped across steep energy wall)`
          : `Live Leap-frog Total Energy (Δt = ${dtFs} fs, LINCS = ${lincsOn ? 'ON' : 'OFF'})`,
        'E_tot',
        0.5
      );
    }
  }

  let rafId = null;
  function animate() {
    if (destroyed) return;
    rafId = requestAnimationFrame(animate);

    pbcGroup.visible = mode === 'pbc';
    emGroup.visible = mode === 'em';
    intGroup.visible = mode === 'integrator';

    if (mode === 'pbc') {
      pbcTime += 0.022;
      cutoffSphere.visible = showCutoffPme;
      pmeGrid.visible = showCutoffPme;
      const basePts = [];
      for (let i = 0; i < CHAIN_N; i++) {
        // Drift chain across right +X boundary continuously
        const ux = -2.0 + ((pbcTime * 1.4) % 12) + i * 0.72;
        const uy = 0.55 * Math.sin(pbcTime + i * 0.6);
        const uz = 0.45 * Math.cos(pbcTime * 0.8 + i * 0.5);
        basePts.push(new THREE.Vector3(ux, uy, uz));
      }
      // In unwrapped mode, center COM inside box cleanly
      const comX = basePts.reduce((s, p) => s + p.x, 0) / CHAIN_N;
      const shiftX = unwrapPbc ? wrapCoord(comX) - comX : 0;

      for (let i = 0; i < CHAIN_N; i++) {
        const px = unwrapPbc ? basePts[i].x + shiftX : wrapCoord(basePts[i].x);
        const py = wrapCoord(basePts[i].y);
        const pz = wrapCoord(basePts[i].z);
        chainMeshes[i].position.set(px, py, pz);
        ghostMeshes[i].visible = showGhosts;
        // Ghost copy in adjacent -X/+X tile
        ghostMeshes[i].position.set(px > 0 ? px - BOX_L : px + BOX_L, py, pz);
      }
      cutoffSphere.position.copy(chainMeshes[2].position);
      for (let i = 0; i < CHAIN_N - 1; i++) {
        bondLines[i].geometry.setFromPoints([chainMeshes[i].position, chainMeshes[i + 1].position]);
        const stretched = chainMeshes[i].position.distanceTo(chainMeshes[i + 1].position) > 2.5;
        bondLines[i].material.color.setHex(stretched ? 0xf43f5e : 0xe2e8f0);
      }
      container.querySelector('#m4-energy').textContent = unwrapPbc ? 'Whole chain' : 'Split across PBC!';
    } else if (mode === 'em') {
      const { totalE, maxF } = stepEm();
      emAtoms.forEach((a, i) => {
        emMeshes[i].position.copy(a.pos);
        const fl = a.force.length();
        emArrows[i].visible = fl > 0.25;
        if (fl > 0.25) {
          emArrows[i].position.copy(a.pos);
          emArrows[i].setDirection(a.force.clone().normalize());
          emArrows[i].setLength(Math.min(2.4, 0.3 + fl * 0.18));
        }
      });
      container.querySelector('#m4-energy').textContent = `Fmax: ${maxF.toFixed(1)}`;
      const stEl = container.querySelector('#m4-status');
      if (maxF < 1.0) {
        stEl.textContent = 'Minimized!';
        stEl.style.color = 'var(--ok-emerald)';
        emRunning = false;
      } else {
        stEl.textContent = emRunning ? 'Relaxing...' : 'Clashing!';
        stEl.style.color = emRunning ? 'var(--warn-amber)' : 'var(--danger-rose)';
      }
    } else {
      stepIntegrator();
      intState.atoms.forEach((at, i) => intMeshes[i].position.copy(at.pos));
      intBonds[0].geometry.setFromPoints([intState.atoms[0].pos, intState.atoms[1].pos]);
      intBonds[1].geometry.setFromPoints([intState.atoms[1].pos, intState.atoms[2].pos]);
      intBonds.forEach((b) => b.material.color.setHex(intState.exploded ? 0xf43f5e : 0x94a3b8));
      const lastE = intState.energyHist[intState.energyHist.length - 1] || 0;
      container.querySelector('#m4-energy').textContent = intState.exploded ? 'NaN / Blowup!' : lastE.toFixed(1);
      const stEl = container.querySelector('#m4-status');
      stEl.textContent = intState.exploded ? 'EXPLODED!' : 'Conserved';
      stEl.style.color = intState.exploded ? 'var(--danger-rose)' : 'var(--ok-emerald)';
      drawPlot();
    }

    controls.update();
    renderer.render(scene, camera);
  }

  function syncUI() {
    container.querySelectorAll('[data-m]').forEach((b) => {
      b.className = `btn ${b.dataset.m === mode ? 'btn-primary' : 'btn-secondary'}`;
    });
    container.querySelector('#ctrl-pbc').style.display = mode === 'pbc' ? 'block' : 'none';
    container.querySelector('#ctrl-em').style.display = mode === 'em' ? 'block' : 'none';
    container.querySelector('#ctrl-int').style.display = mode === 'integrator' ? 'block' : 'none';

    const algoEl = container.querySelector('#m4-algo');
    const stEl = container.querySelector('#m4-status');
    const expEl = container.querySelector('#lab4-explain');
    if (mode === 'pbc') {
      algoEl.textContent = 'PBC + Verlet + PME';
      stEl.textContent = unwrapPbc ? 'Fixed (-pbc mol)' : 'Raw Wrapped';
      stEl.style.color = unwrapPbc ? 'var(--ok-emerald)' : 'var(--warn-amber)';
      expEl.innerHTML =
        '<strong>Why your movie looks "broken":</strong> Notice the red bond jumping across the box when raw PBC wraps beads independently. Toggle <code>trjconv -pbc mol</code> to restore the intact chain!';
    } else if (mode === 'em') {
      algoEl.textContent = 'Steepest Descent (steep)';
      expEl.innerHTML =
        '<strong>Minimization Step 1:</strong> Steepest Descent moves overlapping atoms downhill along negative forces (red arrows) to remove clashes before turning on velocities.';
    } else {
      algoEl.textContent = `Leap-frog (${lincsOn ? 'LINCS ON' : 'No LINCS'})`;
      expEl.innerHTML =
        '<strong>Why Δt = 2 fs Needs LINCS:</strong> Try <code>Δt = 2.0 fs</code> with <code>LINCS OFF</code>—the fast yellow hydrogen spring blows up! Turning <code>LINCS ON</code> locks C–H length and stabilizes 2.0 fs (until ≥ 4.0 fs breaks heavy bonds too).';
    }
    drawPlot();
  }

  function updateQuiz() {
    const sc = SCENARIOS[scenarioIdx];
    container.querySelector('#l4-quiz-score').textContent = `Score: ${score} / ${SCENARIOS.length}`;
    container.querySelector('#l4-quiz-prompt').textContent = sc.prompt;
    const optsEl = container.querySelector('#l4-quiz-options');
    const fbEl = container.querySelector('#l4-quiz-feedback');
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
          container.querySelector('#l4-quiz-score').textContent = `Score: ${score} / ${SCENARIOS.length}`;
        } else {
          btn.style.borderColor = 'var(--danger-rose)';
          btn.style.background = 'rgba(244,63,94,0.14)';
          fbEl.style.color = 'var(--danger-rose)';
          fbEl.textContent = 'Not quite—think about how PBC wrapping vs. time-step stability actually behaves.';
        }
      });
      optsEl.appendChild(btn);
    });
  }

  container.querySelectorAll('[data-m]').forEach((b) =>
    b.addEventListener('click', () => {
      mode = b.dataset.m;
      syncUI();
    })
  );
  container.querySelector('#chk-unwrap').addEventListener('change', (e) => {
    unwrapPbc = e.target.checked;
    syncUI();
  });
  container.querySelector('#chk-ghosts').addEventListener('change', (e) => {
    showGhosts = e.target.checked;
  });
  container.querySelector('#chk-cutoff').addEventListener('change', (e) => {
    showCutoffPme = e.target.checked;
  });
  container.querySelector('#btn-em-run').addEventListener('click', () => {
    emRunning = true;
  });
  container.querySelector('#btn-em-reset').addEventListener('click', resetEmState);
  container.querySelector('#dt-slider').addEventListener('input', (e) => {
    dtFs = Number(e.target.value);
    container.querySelector('#dt-label').textContent = `${dtFs.toFixed(1)} fs`;
    resetIntState();
    syncUI();
  });
  container.querySelector('#chk-lincs').addEventListener('change', (e) => {
    lincsOn = e.target.checked;
    resetIntState();
    syncUI();
  });
  container.querySelector('#btn-int-reset').addEventListener('click', () => {
    resetIntState();
    syncUI();
  });
  container.querySelector('#l4-prev').addEventListener('click', () => {
    scenarioIdx = (scenarioIdx - 1 + SCENARIOS.length) % SCENARIOS.length;
    updateQuiz();
  });
  container.querySelector('#l4-next').addEventListener('click', () => {
    scenarioIdx = (scenarioIdx + 1) % SCENARIOS.length;
    updateQuiz();
  });

  updateQuiz();
  syncUI();
  animate();

  fetch('./data/case4_gmx.json')
    .then((r) => r.json())
    .then((json) => {
      if (destroyed) return;
      gmxData = json;
      drawPlot();
    })
    .catch(() => {});

  const onTheme = () => {
    scene.background = new THREE.Color(getThemePalette().bg3d);
    drawPlot();
  };
  window.addEventListener('bioex-theme-change', onTheme);

  const onResize = () => {
    const nw = vp.clientWidth || 760;
    const nh = vp.clientHeight || 360;
    camera.aspect = nw / nh;
    camera.updateProjectionMatrix();
    renderer.setSize(nw, nh);
  };
  const ro = new ResizeObserver(() => onResize());
  ro.observe(vp);
  window.addEventListener('resize', onResize);

  return () => {
    destroyed = true;
    window.removeEventListener('bioex-theme-change', onTheme);
    window.removeEventListener('resize', onResize);
    ro.disconnect();
    if (rafId) cancelAnimationFrame(rafId);
    controls.dispose();
    renderer.dispose();
  };
}
