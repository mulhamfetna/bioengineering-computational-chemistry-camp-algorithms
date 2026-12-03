import { getThemePalette } from './theme.js';

function drawAxes(ctx, padL, padT, pw, ph, pal, xLabel = '', yLabel = '', title = '', titleCol = null) {
  ctx.strokeStyle = pal.axis;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(padL, padT, pw, ph);
  ctx.font = 'bold 11.5px Inter, sans-serif';
  if (title) {
    ctx.fillStyle = titleCol || pal.text;
    ctx.fillText(title, padL, padT - 9);
  }
  ctx.fillStyle = pal.muted;
  ctx.font = '600 10.5px Inter, sans-serif';
  if (yLabel) {
    ctx.save();
    ctx.translate(padL - 32, padT + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
  }
  if (xLabel) {
    const tw = ctx.measureText(xLabel).width;
    ctx.fillText(xLabel, padL + pw / 2 - tw / 2, padT + ph + 19);
  }
}

function drawPolyline(ctx, ys, padL, padT, pw, ph, col, minY = null, maxY = null, width = 2.4) {
  if (!ys || ys.length < 2) return;
  const lo = minY ?? Math.min(...ys);
  const hi = maxY ?? Math.max(...ys);
  const span = Math.max(1e-6, hi - lo);
  ctx.save();
  ctx.beginPath();
  ctx.rect(padL, padT, pw, ph);
  ctx.clip();
  ctx.strokeStyle = col;
  ctx.lineWidth = width;
  ctx.beginPath();
  ys.forEach((y, i) => {
    const clamped = Math.max(lo, Math.min(hi, y));
    const px = padL + (i / (ys.length - 1)) * pw;
    const py = padT + ph - ((clamped - lo) / span) * ph;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
}

export function startSlideGraphics(moduleKey) {
  let cache = {};
  let tick = 0;

  async function loadData() {
    if (moduleKey === 'm1') {
      const [c1, c2, c3] = await Promise.all([
        fetch('../data/case1_adk.json').then((r) => r.json()).catch(() => null),
        fetch('../data/case2_docking.json').then((r) => r.json()).catch(() => null),
        fetch('../data/case3_ppdocking.json').then((r) => r.json()).catch(() => null),
      ]);
      cache = { c1, c2, c3 };
    } else {
      const [c4, c2md] = await Promise.all([
        fetch('../data/case4_gmx.json').then((r) => r.json()).catch(() => null),
        fetch('../data/case2_md.json').then((r) => r.json()).catch(() => null),
      ]);
      cache = { c4, c2md };
    }
    drawAll();
  }

  function getCanvas(id) {
    const el = document.getElementById(id);
    if (!el) return null;
    const ctx = el.getContext('2d');
    const pal = getThemePalette();
    ctx.fillStyle = pal.bgCanvas;
    ctx.fillRect(0, 0, el.width, el.height);
    return { el, ctx, w: el.width, h: el.height, pal };
  }

  function drawModule1() {
    // 1. SWISS-MODEL Pipeline + Open vs Closed + Alignment Shift
    {
      const g = getCanvas('m1-swiss-anim');
      if (g) {
        const { ctx, pal } = g;
        const t = (tick * 0.04) % 1;
        const steps = ['1. BLAST/HHblits', '2. Alignment', '3. ProMod3', '4. Refine', '5. QMEANDisCo'];
        const bw = 112, gap = 14, x0 = 18, y0 = 18;
        steps.forEach((lbl, idx) => {
          const x = x0 + idx * (bw + gap);
          const active = Math.floor(t * 5) === idx;
          const isWarn = idx === 1;
          roundRect(ctx, x, y0, bw, 44, 8, active ? pal.tealSoft : pal.bgCard, isWarn ? pal.rose : active ? pal.teal : pal.axis);
          ctx.fillStyle = pal.text;
          ctx.font = 'bold 10.5px Inter, sans-serif';
          ctx.fillText(lbl, x + 7, y0 + 26);
          if (idx < 4) {
            ctx.fillStyle = pal.muted;
            ctx.fillText('→', x + bw + 3, y0 + 26);
          }
        });

        roundRect(ctx, 18, 82, 300, 186, 10, pal.bgCard, pal.axis);
        ctx.fillStyle = pal.rose;
        ctx.font = 'bold 12px Inter, sans-serif';
        ctx.fillText('Alignment Shift = Wrong 3D Coordinates', 30, 104);
        const seqA = 'K G A P G A G K G T';
        const shift = Math.sin(tick * 0.07) > 0 ? 1 : 0;
        ctx.font = 'bold 12.5px monospace';
        ctx.fillStyle = pal.teal;
        ctx.fillText('Target:   ' + seqA, 32, 134);
        ctx.fillStyle = shift ? pal.rose : pal.emerald;
        ctx.fillText('Template: ' + (shift ? '  ' + seqA : seqA), 32, 158);
        ctx.fillStyle = pal.muted;
        ctx.font = '11px Inter, sans-serif';
        ctx.fillText(shift ? '⚠ Register shifted! Minimization CANNOT fix this' : '✓ Proper residue alignment', 32, 188);
        ctx.fillText('ProMod3 copies conserved backbone + rotamers', 32, 212);
        ctx.fillText('Loops built via fragment DB / geometry', 32, 232);

        roundRect(ctx, 336, 82, 300, 186, 10, pal.bgCard, pal.axis);
        ctx.fillStyle = pal.navy;
        ctx.font = 'bold 12px Inter, sans-serif';
        ctx.fillText('Template Bias (4AKE Open vs 1AKE Closed)', 348, 104);
        const swing = 18 * (0.5 + 0.5 * Math.sin(tick * 0.05));
        ctx.strokeStyle = pal.teal;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.arc(465, 194, 34, 0.3, Math.PI * 1.4);
        ctx.stroke();
        ctx.strokeStyle = pal.amber;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(465, 160);
        ctx.lineTo(525 - swing, 128 + swing * 0.85);
        ctx.stroke();
        ctx.fillStyle = pal.teal;
        ctx.font = 'bold 11px Inter, sans-serif';
        ctx.fillText('CORE (1.55 Å)', 350, 214);
        ctx.fillStyle = pal.amber;
        ctx.fillText('LID swings 23.95 Å!', 505, 124);
        ctx.fillStyle = pal.muted;
        ctx.font = '11px Inter, sans-serif';
        ctx.fillText('SWISS-MODEL inherits template state literally', 348, 254);
      }
    }

    // 2. AlphaFold2
    {
      const g = getCanvas('m1-af2-anim');
      if (g) {
        const { ctx, pal } = g;
        roundRect(ctx, 14, 16, 195, 240, 10, pal.bgCard, pal.axis);
        ctx.fillStyle = pal.teal;
        ctx.font = 'bold 12px Inter, sans-serif';
        ctx.fillText('1. MSA Co-Evolution', 26, 38);
        const cell = 16;
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 10; c++) {
            const corr = c === 2 || c === 7;
            const pulse = 0.5 + 0.5 * Math.sin(tick * 0.08 + r * 0.5);
            ctx.fillStyle = corr ? `rgba(40,136,136,${0.45 + 0.5 * pulse})` : pal.grid;
            ctx.fillRect(26 + c * cell, 52 + r * cell, cell - 2, cell - 2);
          }
        }
        ctx.fillStyle = pal.muted;
        ctx.font = '11px Inter, sans-serif';
        ctx.fillText('Correlated mutations =', 26, 206);
        ctx.fillText('3D residue contacts', 26, 224);

        roundRect(ctx, 224, 16, 205, 240, 10, pal.bgCard, pal.axis);
        ctx.fillStyle = pal.purple;
        ctx.font = 'bold 12px Inter, sans-serif';
        ctx.fillText('2. Evoformer Triangle Rule', 236, 38);
        const ax = 326, ay = 82, bx = 264, by = 175, cx = 388, cy = 175;
        ctx.strokeStyle = pal.teal;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy); ctx.stroke();
        ctx.strokeStyle = pal.purple;
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(cx, cy); ctx.stroke();
        ctx.setLineDash([]);
        [[ax, ay, 'A'], [bx, by, 'B'], [cx, cy, 'C']].forEach(([px, py, lbl]) => {
          ctx.fillStyle = pal.navy;
          ctx.beginPath(); ctx.arc(px, py, 14, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = pal.dark ? '#080e19' : '#ffffff';
          ctx.font = 'bold 12px Inter, sans-serif';
          ctx.fillText(lbl, px - 4, py + 4);
        });
        ctx.fillStyle = pal.muted;
        ctx.font = '11px Inter, sans-serif';
        ctx.fillText('d(A,C) ≤ d(A,B) + d(B,C)', 255, 212);
        ctx.fillText('Enforces 3D geometry', 264, 230);

        roundRect(ctx, 444, 16, 198, 240, 10, pal.bgCard, pal.axis);
        ctx.fillStyle = pal.navy;
        ctx.font = 'bold 12px Inter, sans-serif';
        ctx.fillText('3. IPA (Rotation Invariant)', 456, 38);
        const ang = tick * 0.03;
        const ox = 543, oy = 132;
        const pts = [[-36, -20], [0, -40], [38, -8], [22, 36], [-28, 30]].map(([px, py]) => [
          ox + px * Math.cos(ang) - py * Math.sin(ang),
          oy + px * Math.sin(ang) + py * Math.cos(ang),
        ]);
        ctx.strokeStyle = pal.amber;
        ctx.lineWidth = 4;
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.stroke();
        pts.forEach(([x, y]) => {
          ctx.fillStyle = pal.teal;
          ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
        });
        ctx.fillStyle = pal.muted;
        ctx.font = '11px Inter, sans-serif';
        ctx.fillText('Local frames rotate cleanly', 462, 210);
        ctx.fillText('+ 3x Recycling refinement', 462, 228);
      }
    }

    // 3. Real Case 1 pLDDT vs PAE Heatmap (labels moved cleanly above axes!)
    {
      const g = getCanvas('m1-case1-charts');
      if (g && cache.c1) {
        const { ctx, pal } = g;
        const c1 = cache.c1;
        drawAxes(ctx, 50, 44, 286, 196, pal, 'Residue 1 → 214', 'Score / Shift');
        ctx.font = 'bold 11px Inter, sans-serif';
        ctx.fillStyle = pal.navy;
        ctx.fillText('— pLDDT (>90)', 52, 22);
        ctx.fillStyle = pal.amber;
        ctx.fillText('— LID Shift (23.95 Å)', 160, 22);
        drawPolyline(ctx, c1.illustrative_plddt, 50, 44, 286, 196, pal.navy, 0, 105, 2.4);
        drawPolyline(ctx, c1.ca_shifts, 50, 44, 286, 196, pal.amber, 0, 30, 2.2);

        const m = c1.illustrative_pae_blocks.length;
        const size = 196, x0 = 398, y0 = 44;
        const cell = size / m;
        for (let i = 0; i < m; i++) {
          for (let j = 0; j < m; j++) {
            const err = c1.illustrative_pae_blocks[i][j];
            ctx.fillStyle = err <= 4 ? pal.emerald : err <= 9 ? pal.teal : err <= 14 ? pal.amber : pal.rose;
            ctx.fillRect(x0 + j * cell, y0 + i * cell, Math.ceil(cell), Math.ceil(cell));
          }
        }
        ctx.strokeStyle = pal.axis;
        ctx.strokeRect(x0, y0, size, size);
        ctx.fillStyle = pal.text;
        ctx.font = 'bold 11px Inter, sans-serif';
        ctx.fillText('PAE Matrix (Red = Domain Error)', x0 - 4, 22);
        ctx.fillStyle = pal.muted;
        ctx.font = '10.5px Inter, sans-serif';
        ctx.fillText('Residue j (1 → 214)', x0 + 48, 259);
      }
    }

    // 4. MODELLER Restraints Visual (fixed right subplot yLabel placement)
    {
      const g = getCanvas('m1-modeller-fig');
      if (g) {
        const { ctx, pal } = g;
        drawAxes(ctx, 52, 38, 248, 185, pal, 'Distance r (Å)', 'PDF', 'Template Restraint P(d_ij)', pal.purple);
        const pdf = [];
        for (let i = 0; i <= 100; i++) {
          const x = i / 100;
          pdf.push(0.85 * Math.exp(-((x - 0.5) ** 2) / 0.025));
        }
        drawPolyline(ctx, pdf, 52, 38, 248, 185, pal.purple, 0, 1, 2.8);

        drawAxes(ctx, 372, 38, 248, 185, pal, 'CG + Sim. Annealing Steps', 'Violation', 'Objective Function Minimized', pal.teal);
        const obj = [];
        for (let i = 0; i <= 100; i++) {
          const x = i / 100;
          obj.push(0.9 * Math.exp(-3.2 * x) + 0.08 * Math.exp(-1.5 * x) * Math.sin(24 * x));
        }
        drawPolyline(ctx, obj, 372, 38, 248, 185, pal.teal, 0, 1, 2.6);
      }
    }

    // 5. Ligand Docking Problem
    {
      const g = getCanvas('m1-dock-problem');
      if (g) {
        const { ctx, pal } = g;
        drawAxes(ctx, 56, 36, 565, 192, pal, 'Pose Configuration Space (x, y, z, rot, torsions)', 'Energy', 'Non-Convex Energy Landscape: Search vs. Scoring');
        const ys = [];
        for (let i = 0; i <= 120; i++) {
          const x = i / 120;
          ys.push(
            -0.85 * Math.exp(-((x - 0.30) ** 2) / 0.004) -
            0.70 * Math.exp(-((x - 0.72) ** 2) / 0.012) +
            0.10 * Math.sin(26 * x)
          );
        }
        drawPolyline(ctx, ys, 56, 36, 565, 192, pal.navy, -1.05, 0.35, 2.6);
        const nx = 56 + 0.3 * 565;
        ctx.fillStyle = pal.emerald;
        ctx.beginPath(); ctx.arc(nx, 200, 7, 0, Math.PI * 2); ctx.fill();
        ctx.font = 'bold 11.5px Inter, sans-serif';
        ctx.fillText('True Crystal Pose', nx + 12, 204);

        const dx = 56 + 0.72 * 565;
        ctx.fillStyle = pal.rose;
        ctx.beginPath(); ctx.arc(dx, 178, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillText('Decoy Minimum (Search/Score Trap)', dx - 120, 148);
      }
    }

    // 6. AutoDock Vina ILS + Real 3PTB Bars (clean axis separation!)
    {
      const g = getCanvas('m1-vina-fig');
      if (g) {
        const { ctx, pal } = g;
        roundRect(ctx, 16, 16, 275, 240, 10, pal.bgCard, pal.teal);
        ctx.fillStyle = pal.teal;
        ctx.font = 'bold 11.5px Inter, sans-serif';
        ctx.fillText('Animated ILS + BFGS Inside Box', 28, 38);
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = pal.teal;
        ctx.strokeRect(36, 52, 235, 162);
        ctx.setLineDash([]);
        for (let k = 0; k < 6; k++) {
          const ph = (tick * 0.04 + k * 1.1) % (Math.PI * 2);
          const wx = 152 + (78 - 42 * (0.5 + 0.5 * Math.sin(ph))) * Math.cos(k * 1.3);
          const wy = 132 + (54 - 30 * (0.5 + 0.5 * Math.sin(ph))) * Math.sin(k * 1.7);
          ctx.fillStyle = k === 0 ? pal.emerald : pal.amber;
          ctx.beginPath(); ctx.arc(wx, wy, 5.5, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = pal.muted;
        ctx.font = '10.5px Inter, sans-serif';
        ctx.fillText('exhaustiveness = parallel search restarts', 28, 238);

        drawAxes(ctx, 355, 36, 276, 190, pal, '', 'RMSD (Å)', 'Verified 3PTB + BEN Vina RMSD');
        const bars = [
          { lbl: 'Pocket', rmsd: 0.39, col: pal.emerald },
          { lbl: 'Shifted', rmsd: 17.29, col: pal.rose },
          { lbl: 'Blind ex=1', rmsd: 11.09, col: pal.rose },
          { lbl: 'Blind ex=16', rmsd: 0.37, col: pal.emerald },
        ];
        bars.forEach((b, i) => {
          const bx = 370 + i * 66;
          const bh = (b.rmsd / 20) * 176;
          ctx.fillStyle = b.col;
          ctx.fillRect(bx, 226 - bh, 40, bh);
          ctx.fillStyle = pal.text;
          ctx.font = 'bold 10.5px Inter, sans-serif';
          ctx.fillText(b.rmsd.toFixed(2) + 'Å', bx + 2, 220 - bh);
          ctx.fillStyle = pal.muted;
          ctx.font = '10px Inter, sans-serif';
          ctx.fillText(b.lbl, bx - 2, 244);
        });
      }
    }

    // 7. AutoDock 4 Lamarckian GA (clean edge-to-edge arrows)
    {
      const g = getCanvas('m1-ad4-fig');
      if (g) {
        const { ctx, pal } = g;
        const nodes = [
          [110, 82, '1. Pose Population'],
          [320, 82, '2. Crossover + Mutate'],
          [530, 82, '3. Local Search'],
          [320, 198, '4. Lamarckian Write-Back'],
        ];
        ctx.strokeStyle = pal.purple;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(188, 82); ctx.lineTo(242, 82);
        ctx.moveTo(398, 82); ctx.lineTo(452, 82);
        ctx.moveTo(520, 106); ctx.lineTo(398, 188);
        ctx.moveTo(242, 188); ctx.lineTo(120, 106);
        ctx.stroke();
        nodes.forEach(([x, y, txt]) => {
          roundRect(ctx, x - 78, y - 24, 156, 48, 8, pal.purpleSoft, pal.purple);
          ctx.fillStyle = pal.text;
          ctx.font = 'bold 11px Inter, sans-serif';
          ctx.fillText(txt, x - 66, y + 4);
        });
        ctx.fillStyle = pal.muted;
        ctx.font = '11px Inter, sans-serif';
        ctx.fillText('Reads precomputed 3D AutoGrid lookup maps (autogrid4)', 160, 254);
      }
    }

    // 8. Boltz-2 Diffusion Denoising
    {
      const g = getCanvas('m1-boltz-anim');
      if (g) {
        const { ctx, pal } = g;
        const phase = (tick * 0.018) % 1.3;
        const progress = Math.min(1, phase);
        roundRect(ctx, 18, 18, 610, 236, 10, pal.bgCard, pal.teal);
        ctx.fillStyle = pal.teal;
        ctx.font = 'bold 12px Inter, sans-serif';
        ctx.fillText(`Diffusion Step t = ${Math.round((1 - progress) * 100)}% Noise → ${progress === 1 ? 'Joint Complex Ready!' : 'Denoising Protein + Ligand Together'}`, 32, 42);

        const targetPts = [
          [240, 120], [265, 92], [305, 85], [345, 95], [375, 128], [360, 168], [318, 185], [272, 178],
        ];
        targetPts.forEach(([tx, ty], i) => {
          const rx = 310 + Math.sin(i * 4.1) * 190;
          const ry = 140 + Math.cos(i * 3.7) * 80;
          const cx = rx * (1 - progress) + tx * progress;
          const cy = ry * (1 - progress) + ty * progress;
          ctx.fillStyle = pal.teal;
          ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2); ctx.fill();
        });
        const lx = 490 * (1 - progress) + 312 * progress;
        const ly = 72 * (1 - progress) + 135 * progress;
        ctx.fillStyle = pal.amber;
        ctx.beginPath(); ctx.arc(lx, ly, 12, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = pal.text;
        ctx.font = 'bold 11px Inter, sans-serif';
        ctx.fillText('Ligand', lx - 16, ly + 24);
      }
    }

    // 9. Nanoparticle Contact Inflation (clean right yLabel & no bottom label crowding)
    {
      const g = getCanvas('m1-nano-fig');
      if (g) {
        const { ctx, pal } = g;
        roundRect(ctx, 16, 18, 284, 236, 10, pal.bgCard, pal.axis);
        ctx.fillStyle = pal.teal;
        ctx.font = 'bold 11.5px Inter, sans-serif';
        ctx.fillText('Organic Drug vs. Rigid Nanoparticle', 28, 40);
        ctx.fillStyle = pal.emerald;
        ctx.beginPath(); ctx.arc(74, 110, 14, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = pal.text; ctx.font = '11px Inter, sans-serif';
        ctx.fillText('Small Drug (~300 Da)', 100, 106);
        ctx.fillStyle = pal.muted;
        ctx.fillText('Fitted weights + torsion penalty', 100, 122);

        ctx.strokeStyle = pal.purple; ctx.setLineDash([4, 3]); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(74, 186, 34, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = pal.amber;
        ctx.beginPath(); ctx.arc(74, 186, 24, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = pal.text;
        ctx.fillText('Nanoparticle (N_rot = 0)', 116, 178);
        ctx.fillStyle = pal.rose;
        ctx.fillText('Missing corona & zeta charge!', 116, 196);

        drawAxes(ctx, 360, 36, 266, 190, pal, '', '-Score (kcal/mol)', 'Artificial Contact-Count Inflation');
        const items = [
          { l: 'True Drug', v: 8.2, c: pal.emerald },
          { l: 'Rigid NP Artifact', v: 18.5, c: pal.rose },
        ];
        items.forEach((it, idx) => {
          const bx = 405 + idx * 112;
          const bh = (it.v / 22) * 176;
          ctx.fillStyle = it.c;
          ctx.fillRect(bx, 226 - bh, 60, bh);
          ctx.fillStyle = pal.text;
          ctx.font = 'bold 12px Inter, sans-serif';
          ctx.fillText('-' + it.v.toFixed(1), bx + 10, 220 - bh);
          ctx.fillStyle = pal.muted;
          ctx.font = '10.5px Inter, sans-serif';
          ctx.fillText(it.l, bx - 6, 244);
        });
      }
    }

    // 10. HADDOCK 3-Stage Funnel
    {
      const g = getCanvas('m1-haddock-fig');
      if (g) {
        const { ctx, pal } = g;
        const stages = [
          { lbl: 'AIR Restraints', sub: 'Active ↔ Active/Passive springs', w: 540, c: pal.purple },
          { lbl: 'Stage it0 (Rigid-Body)', sub: '1,000s random starts minimized', w: 450, c: pal.navy },
          { lbl: 'Stage it1 (Semi-Flexible)', sub: 'Simulated annealing: sidechains → backbone', w: 360, c: pal.teal },
          { lbl: 'Water Refinement', sub: 'Explicit solvent interface polish + Clustering', w: 280, c: pal.emerald },
        ];
        stages.forEach((st, i) => {
          const x = 325 - st.w / 2;
          const y = 16 + i * 60;
          roundRect(ctx, x, y, st.w, 48, 10, pal.bgCard, st.c);
          ctx.fillStyle = st.c;
          ctx.font = 'bold 12.5px Inter, sans-serif';
          ctx.fillText(st.lbl, x + 16, y + 20);
          ctx.fillStyle = pal.muted;
          ctx.font = '11px Inter, sans-serif';
          ctx.fillText(st.sub, x + 16, y + 38);
        });
      }
    }

    // 11. ClusPro Scatter (callouts cleanly separated from dots!)
    {
      const g = getCanvas('m1-cluspro-fig');
      if (g && cache.c3) {
        const { ctx, pal } = g;
        drawAxes(ctx, 64, 36, 560, 192, pal, 'Interface RMSD (Å)', 'PIPER Energy', 'ClusPro 9 Å Consensus Cluster vs. Isolated Artifact');
        const cols = [pal.emerald, pal.amber, pal.rose];
        cache.c3.scatter.forEach((pt) => {
          const px = 64 + (Math.min(25, pt.irmsd) / 25) * 560;
          const py = 36 + ((-850 - pt.energy) / 380) * 192;
          ctx.fillStyle = cols[pt.cluster];
          ctx.beginPath(); ctx.arc(px, py, pt.cluster === 2 ? 7 : 5, 0, Math.PI * 2); ctx.fill();
        });
        ctx.font = 'bold 11.5px Inter, sans-serif';
        ctx.fillStyle = pal.emerald;
        ctx.fillText('Cluster 0 (Size 24) — Winner!', 130, 74);
        ctx.fillStyle = pal.amber;
        ctx.fillText('Cluster 1 (Size 9)', 360, 64);
        ctx.fillStyle = pal.rose;
        ctx.fillText('Lone Spike (-1195, Size 1) — Artifact', 310, 212);
      }
    }
  }

  function drawModule2() {
    // 1. PBC Pac-Man
    {
      const g = getCanvas('m2-pbc-anim');
      if (g) {
        const { ctx, pal } = g;
        const size = 200, x0 = 40, y0 = 28;
        ctx.strokeStyle = pal.teal; ctx.lineWidth = 2.4; ctx.strokeRect(x0, y0, size, size);
        ctx.strokeStyle = pal.grid; ctx.setLineDash([4, 4]); ctx.strokeRect(x0 + size, y0, 110, size); ctx.setLineDash([]);

        const drift = (tick * 1.4) % size;
        const pts = [0, 1, 2, 3].map((k) => [x0 + ((drift + k * 24) % size), y0 + 100 + 14 * Math.sin(k + tick * 0.05)]);
        for (let i = 0; i < pts.length - 1; i++) {
          const jump = Math.abs(pts[i][0] - pts[i + 1][0]) > size * 0.5;
          ctx.strokeStyle = jump ? pal.rose : pal.text; ctx.lineWidth = jump ? 3 : 2.4;
          ctx.beginPath(); ctx.moveTo(pts[i][0], pts[i][1]); ctx.lineTo(pts[i + 1][0], pts[i + 1][1]); ctx.stroke();
        }
        pts.forEach(([px, py]) => {
          ctx.fillStyle = pal.teal; ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2); ctx.fill();
        });

        const fx0 = 395;
        ctx.strokeStyle = pal.emerald; ctx.lineWidth = 2.4; ctx.strokeRect(fx0, y0, size, size);
        for (let k = 0; k < 4; k++) {
          const px = fx0 + 64 + k * 24;
          const py = y0 + 100 + 14 * Math.sin(k + tick * 0.05);
          if (k < 3) {
            ctx.strokeStyle = pal.emerald;
            ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 24, y0 + 100 + 14 * Math.sin(k + 1 + tick * 0.05)); ctx.stroke();
          }
          ctx.fillStyle = pal.emerald; ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = pal.text; ctx.font = 'bold 12px Inter, sans-serif';
        ctx.fillText('Raw .xtc (Splits across wall!)', 46, 250);
        ctx.fillStyle = pal.emerald;
        ctx.fillText('After gmx trjconv -pbc mol -center', 392, 250);
      }
    }

    // 2. Cutoff + PME Ewald Curves (clamped cleanly inside plot box!)
    {
      const g = getCanvas('m2-pme-fig');
      if (g) {
        const { ctx, pal } = g;
        drawAxes(ctx, 56, 36, 560, 195, pal, 'Inter-atomic Distance r (nm)', 'Force', 'Coulomb Truncation Spike vs. Smooth PME');
        const ysHard = [], ysPme = [];
        for (let i = 1; i <= 120; i++) {
          const r = 0.36 + (i / 120) * 1.3;
          const val = 1 / (r * r);
          ysHard.push(r < 1.0 ? val : 0);
          ysPme.push(val);
        }
        drawPolyline(ctx, ysPme, 56, 36, 560, 195, pal.teal, 0, 8, 2.8);
        drawPolyline(ctx, ysHard, 56, 36, 560, 195, pal.rose, 0, 8, 2.0);
        ctx.setLineDash([5, 4]); ctx.strokeStyle = pal.amber;
        const rcutX = 56 + ((1.0 - 0.36) / 1.3) * 560;
        ctx.beginPath(); ctx.moveTo(rcutX, 36); ctx.lineTo(rcutX, 231); ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = 'bold 11.5px Inter, sans-serif';
        ctx.fillStyle = pal.rose; ctx.fillText('Simple Cutoff (Sudden Jump at 1.0 nm)', 255, 68);
        ctx.fillStyle = pal.teal; ctx.fillText('PME (Short-range + FFT Long-range Smooth)', 255, 88);
      }
    }

    // 3. Real 1L2Y EM Potential Energy (title cleanly above plot!)
    {
      const g = getCanvas('m2-em-fig');
      if (g && cache.c4) {
        const { ctx, pal } = g;
        drawAxes(ctx, 68, 36, 550, 195, pal, 'Minimization Step (steep)', 'kJ/mol', 'Real GROMACS 1L2Y Steepest Descent Relaxation', pal.amber);
        drawPolyline(ctx, cache.c4.em.step, cache.c4.em.potential_kj, 68, 36, 550, 195, pal.amber, null, null, 2.8);
      }
    }

    // 4. Leap-Frog Staggered Timeline + Clamped Stability Curve
    {
      const g = getCanvas('m2-leapfrog-anim');
      if (g) {
        const { ctx, pal } = g;
        roundRect(ctx, 18, 14, 606, 102, 10, pal.bgCard, pal.teal);
        ctx.fillStyle = pal.teal; ctx.font = 'bold 11.5px Inter, sans-serif';
        ctx.fillText('Leap-Frog Staggering (integrator = md): Velocities & Positions Leap Past Each Other', 30, 34);
        const phase = (tick * 0.03) % 1;
        for (let k = 0; k < 4; k++) {
          const x = 70 + k * 140;
          ctx.fillStyle = pal.navy; ctx.beginPath(); ctx.arc(x, 74, 6.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = pal.text; ctx.font = '10.5px monospace'; ctx.fillText(`x(t+${k}Δt)`, x - 22, 98);
          if (k < 3) {
            ctx.fillStyle = pal.amber; ctx.beginPath(); ctx.arc(x + 70, 58, 6.5, 0, Math.PI * 2); ctx.fill();
            ctx.fillText(`v(t+${k}.5Δt)`, x + 38, 49);
          }
        }
        ctx.fillStyle = pal.emerald; ctx.beginPath(); ctx.arc(70 + phase * 420, 66, 5, 0, Math.PI * 2); ctx.fill();

        drawAxes(ctx, 56, 142, 560, 100, pal, 'Simulation Steps', 'Energy', 'Euler Blowup vs. Symplectic Leap-Frog');
        const eul = [], ver = [];
        for (let i = 0; i < 60; i++) {
          eul.push(Math.min(2.4, 0.25 + 0.014 * i * i * 0.065));
          ver.push(0.35 + 0.08 * Math.sin(i * 0.6));
        }
        drawPolyline(ctx, eul, 56, 142, 560, 100, pal.rose, 0, 2.5, 2.2);
        drawPolyline(ctx, ver, 56, 142, 560, 100, pal.emerald, 0, 2.5, 2.6);
        ctx.font = 'bold 11px Inter, sans-serif';
        ctx.fillStyle = pal.rose; ctx.fillText('Euler / dt=6fs (Explodes!)', 430, 162);
        ctx.fillStyle = pal.emerald; ctx.fillText('Leap-frog 2 fs (Conserved)', 120, 206);
      }
    }

    // 5. LINCS vs H-bond Oscillation
    {
      const g = getCanvas('m2-lincs-anim');
      if (g) {
        const { ctx, pal } = g;
        drawAxes(ctx, 54, 36, 564, 195, pal, 'Time (fs)', 'Bond', 'Fast C–H Vibration vs. LINCS Rigid Constraint');
        const ysCH = [], ysLincs = [];
        for (let i = 0; i <= 120; i++) {
          const t = i * 0.25 + tick * 0.15;
          ysCH.push(0.5 + 0.35 * Math.sin(t * 2.2));
          ysLincs.push(0.5);
        }
        drawPolyline(ctx, ysCH, 54, 36, 564, 195, pal.rose, 0, 1, 2.2);
        drawPolyline(ctx, ysLincs, 54, 36, 564, 195, pal.teal, 0, 1, 3.0);
        ctx.font = 'bold 11.5px Inter, sans-serif';
        ctx.fillStyle = pal.rose; ctx.fillText('Free C–H / O–H (~10 fs vibration forces Δt ≤ 1 fs)', 76, 56);
        ctx.fillStyle = pal.teal; ctx.fillText('LINCS / SETTLE frozen bond → unlocks Δt = 2 fs (2x faster!)', 76, 134);
      }
    }

    // 6. Real 1L2Y V-rescale vs Berendsen (legend cleanly above plot axes!)
    {
      const g = getCanvas('m2-thermo-fig');
      if (g && cache.c4) {
        const { ctx, pal } = g;
        const y1 = cache.c4.nvt_vrescale.temp_k;
        const y2 = cache.c4.nvt_berendsen.temp_k;
        const all = y1.concat(y2);
        drawAxes(ctx, 56, 44, 560, 186, pal, 'Time (0 → 20 ps)', 'Temp (K)');
        ctx.font = 'bold 11px Inter, sans-serif';
        ctx.fillStyle = pal.emerald;
        ctx.fillText(`— V-rescale (SD ${cache.c4.meta.vrescale_temp_std} K)`, 58, 20);
        ctx.fillStyle = pal.amber;
        ctx.fillText(`— Berendsen (SD ${cache.c4.meta.berendsen_temp_std} K, suppressed!)`, 255, 20);
        drawPolyline(ctx, y1, 56, 44, 560, 186, pal.emerald, Math.min(...all), Math.max(...all), 2.4);
        drawPolyline(ctx, y2, 56, 44, 560, 186, pal.amber, Math.min(...all), Math.max(...all), 2.2);
      }
    }

    // 7. Real 1L2Y NPT C-rescale + Breathing Box
    {
      const g = getCanvas('m2-baro-fig');
      if (g && cache.c4) {
        const { ctx, pal } = g;
        drawAxes(ctx, 64, 38, 355, 192, pal, 'NPT Equilibration (0 → 20 ps)', 'bar', 'Real 1L2Y NPT C-rescale Pressure', pal.teal);
        drawPolyline(ctx, cache.c4.npt_pressure.press_bar, 64, 38, 355, 192, pal.teal, null, null, 2.2);

        const s = 10 * Math.sin(tick * 0.08);
        roundRect(ctx, 444, 24, 186, 224, 10, pal.bgCard, pal.axis);
        ctx.strokeStyle = pal.teal; ctx.lineWidth = 2.6;
        ctx.strokeRect(496 - s * 0.5, 52 - s * 0.5, 80 + s, 64 + s);
        ctx.fillStyle = pal.teal; ctx.font = 'bold 11px Inter, sans-serif';
        ctx.fillText('C-rescale (Isotropic)', 470, 146);

        ctx.strokeStyle = pal.purple;
        ctx.beginPath();
        ctx.moveTo(496 + s * 0.4, 166); ctx.lineTo(576 + s * 0.4, 166);
        ctx.lineTo(568 - s * 0.4, 204); ctx.lineTo(488 - s * 0.4, 204); ctx.closePath(); ctx.stroke();
        ctx.fillStyle = pal.purple;
        ctx.fillText('Parrinello–Rahman', 470, 228);
      }
    }

    // 8. Real 1L2Y RMSD + RMSF (clean headers & yLabels!)
    {
      const g = getCanvas('m2-rmsd-fig');
      if (g && cache.c4) {
        const { ctx, pal } = g;
        drawAxes(ctx, 54, 36, 250, 188, pal, 'Time (0 → 100 ps)', 'nm', '1L2Y Backbone RMSD (nm)', pal.teal);
        drawPolyline(ctx, cache.c4.rmsd.nm, 54, 36, 250, 188, pal.teal, 0, Math.max(...cache.c4.rmsd.nm) * 1.1, 2.4);

        drawAxes(ctx, 372, 36, 250, 188, pal, 'Residue 1 → 20', 'nm', 'Per-Residue RMSF (Flexible Loops)', pal.rose);
        const ys = cache.c4.rmsf.nm;
        const maxY = Math.max(...ys) * 1.1;
        const bw = 250 / ys.length;
        ys.forEach((v, i) => {
          const bh = (v / maxY) * 188;
          ctx.fillStyle = v > maxY * 0.6 ? pal.rose : pal.navy;
          ctx.fillRect(372 + i * bw, 224 - bh, Math.max(2, bw - 2), bh);
        });
      }
    }

    // 9. Real 1L2Y PCA + Block Averaging (fixed right yLabel!)
    {
      const g = getCanvas('m2-pca-block-fig');
      if (g && cache.c4) {
        const { ctx, pal } = g;
        const pc1 = cache.c4.pca.pc1, pc2 = cache.c4.pca.pc2;
        drawAxes(ctx, 54, 36, 250, 188, pal, 'PC1 (Dominant Motion)', 'PC2', 'Real 1L2Y PCA Essential Space', pal.navy);
        const minX = Math.min(...pc1), maxX = Math.max(...pc1);
        const minY = Math.min(...pc2), maxY = Math.max(...pc2);
        pc1.forEach((x, i) => {
          const px = 54 + ((x - minX) / Math.max(1e-4, maxX - minX)) * 250;
          const py = 224 - ((pc2[i] - minY) / Math.max(1e-4, maxY - minY)) * 188;
          ctx.fillStyle = i < pc1.length / 2 ? pal.teal : pal.amber;
          ctx.beginPath(); ctx.arc(px, py, 3.2, 0, Math.PI * 2); ctx.fill();
        });

        drawAxes(ctx, 372, 36, 250, 188, pal, 'Block Size B (Frames)', 'Std Error', 'Block Averaging Plateau = True Error', pal.emerald);
        const vals = cache.c4.rmsd.nm;
        const ses = [];
        for (let b = 1; b <= 16; b++) {
          const nb = Math.floor(vals.length / b);
          if (nb < 3) break;
          const means = [];
          for (let k = 0; k < nb; k++) means.push(vals.slice(k * b, (k + 1) * b).reduce((a, c) => a + c, 0) / b);
          const avg = means.reduce((a, c) => a + c, 0) / nb;
          const v = means.reduce((a, c) => a + (c - avg) ** 2, 0) / (nb - 1);
          ses.push(Math.sqrt(v / nb));
        }
        drawPolyline(ctx, ses, 372, 36, 250, 188, pal.emerald, 0, Math.max(...ses) * 1.1, 2.8);
      }
    }

    // 10. TICA & MSM Further Reading Graph (labels neatly inside bounds!)
    {
      const g = getCanvas('m2-tica-msm-fig');
      if (g) {
        const { ctx, pal } = g;
        roundRect(ctx, 16, 18, 290, 236, 10, pal.bgCard, pal.purple);
        ctx.fillStyle = pal.purple; ctx.font = 'bold 11.5px Inter, sans-serif';
        ctx.fillText('PCA (Variance) vs. TICA (Slow Kinetics)', 28, 42);
        ctx.strokeStyle = pal.muted; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.ellipse(155, 140, 88, 28, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = pal.amber; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(82, 140); ctx.lineTo(228, 140); ctx.stroke();
        ctx.strokeStyle = pal.purple; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(155, 104); ctx.lineTo(155, 192); ctx.stroke();
        ctx.fillStyle = pal.amber; ctx.fillText('PCA (Fast wide wobble)', 82, 96);
        ctx.fillStyle = pal.purple; ctx.fillText('TICA (Slow state jump)', 90, 218);

        roundRect(ctx, 324, 18, 300, 236, 10, pal.bgCard, pal.purple);
        ctx.fillStyle = pal.purple;
        ctx.fillText('Markov State Model (Transitions T_ij)', 340, 42);
        const st = [[395, 138, 'Unbound'], [490, 92, 'Interm.'], [565, 178, 'Bound']];
        ctx.strokeStyle = pal.teal; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(395, 138); ctx.lineTo(490, 92); ctx.lineTo(565, 178); ctx.stroke();
        st.forEach(([x, y, l]) => {
          ctx.fillStyle = pal.purple; ctx.beginPath(); ctx.arc(x, y, 24, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffffff'; ctx.font = 'bold 10px Inter, sans-serif'; ctx.fillText(l, x - 20, y + 4);
        });
      }
    }

    // 11. 5 Enhanced Sampling Diagrams (1120x320 crisp layout, zero mid-word breaks!)
    {
      const g = getCanvas('m2-enhanced-fig');
      if (g) {
        const { ctx, pal } = g;
        const cards = [
          { t: 'Umbrella + WHAM', l1: 'Harmonic spring', l2: 'windows along path' },
          { t: 'Metadynamics', l1: 'Fill energy wells', l2: 'with sand hills' },
          { t: 'REMD Replicas', l1: 'Swap temperatures', l2: '300 K ↔ 450 K' },
          { t: 'Steered MD', l1: 'Pull ligand out', l2: 'with moving force' },
          { t: 'FEP / TI', l1: 'Alchemical morph', l2: 'along λ: 0 → 1' },
        ];
        cards.forEach((c, i) => {
          const x = 18 + i * 220;
          roundRect(ctx, x, 20, 204, 280, 12, pal.bgCard, pal.purple);
          ctx.fillStyle = pal.purple; ctx.font = 'bold 15px Inter, sans-serif';
          ctx.fillText(c.t, x + 16, 48);

          // Mini energy well curve
          ctx.strokeStyle = pal.muted; ctx.lineWidth = 2.2;
          ctx.beginPath();
          for (let k = 0; k <= 50; k++) {
            const u = -1.35 + (k / 50) * 2.7;
            const v = 0.75 * (u ** 4 - 2 * u ** 2 + 1.15);
            const px = x + 18 + (k / 50) * 168;
            const py = 192 - v * 48;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();

          ctx.fillStyle = i === 1 ? pal.purple : pal.teal;
          ctx.beginPath();
          ctx.arc(x + 60 + ((tick * 1.3 + i * 20) % 84), 140, 7, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = pal.text; ctx.font = '600 13px Inter, sans-serif';
          ctx.fillText(c.l1, x + 16, 246);
          ctx.fillStyle = pal.muted;
          ctx.fillText(c.l2, x + 16, 268);
        });
      }
    }
  }

  function drawAll() {
    if (moduleKey === 'm1') drawModule1();
    else drawModule2();
  }

  let interval = setInterval(() => {
    tick += 1;
    drawAll();
  }, 55);

  window.addEventListener('bioex-theme-change', drawAll);
  loadData();

  return () => {
    clearInterval(interval);
    window.removeEventListener('bioex-theme-change', drawAll);
  };
}
