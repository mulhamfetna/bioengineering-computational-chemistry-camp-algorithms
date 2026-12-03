export function renderHome(container, navigate) {
  container.innerHTML = `
    <section class="panel" style="margin-bottom: 1.25rem; border-top: 4px solid var(--bioex-teal);">
      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:1rem; align-items:center;">
        <div>
          <span class="badge badge-main">Teal = Live Main Content</span>
          <span class="badge badge-further" style="margin-left:0.4rem;">Purple = Further Reading</span>
          <h1 style="margin:0.65rem 0 0.35rem; font-size:1.65rem; color:var(--bioex-navy);">Computational Chemistry Algorithms — Interactive 3D Portal</h1>
          <p style="margin:0; color:var(--text-muted); max-width:78ch;">
            Built in the official <strong>Bioinformatics Explorer</strong> visual system. Compare why tools disagree for the same complex
            (<strong>Module 1: Tool Choice &amp; Trust</strong>) and how default GROMACS algorithms shape trajectories
            (<strong>Module 2: MD Engines &amp; Analysis Maths</strong>).
          </p>
        </div>
        <div style="display:flex; gap:0.6rem; flex-wrap:wrap;">
          <a class="btn btn-primary" href="./slides/module1-algorithms.html">Launch Algorithms I Slides</a>
          <a class="btn btn-purple" href="./slides/module2-algorithms.html">Launch Algorithms II Slides</a>
        </div>
      </div>
    </section>

    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(290px, 1fr)); gap:1rem;">
      <article class="panel card-main">
        <span class="badge badge-main">Module 1 · Lab 1</span>
        <h3 style="margin:0.6rem 0 0.3rem; color:var(--bioex-navy);">Protein Modelling Detective</h3>
        <p style="color:var(--text-muted); font-size:0.9rem;">
          Compare template copying (<strong>SWISS-MODEL</strong>) vs. evolutionary deep learning (<strong>AlphaFold2</strong>) on <code>4AKE/1AKE</code>,
          and see why <strong>PAE</strong> beats <strong>pLDDT</strong> before docking.
        </p>
        <button class="btn btn-primary" data-go="lab1">Open Lab 1</button>
      </article>

      <article class="panel card-main">
        <span class="badge badge-main">Module 1 · Lab 2</span>
        <h3 style="margin:0.6rem 0 0.3rem; color:var(--bioex-navy);">Docking Box &amp; Scoring Trap</h3>
        <p style="color:var(--text-muted); font-size:0.9rem;">
          Explore real <code>3PTB + BEN</code> <strong>AutoDock Vina</strong> runs, Grid Box limits, <code>exhaustiveness</code>,
          <strong>Boltz-2</strong> diffusion co-folding, and nanoparticle pitfalls.
        </p>
        <button class="btn btn-primary" data-go="lab2">Open Lab 2</button>
      </article>

      <article class="panel card-main">
        <span class="badge badge-main">Module 1 · Lab 3</span>
        <h3 style="margin:0.6rem 0 0.3rem; color:var(--bioex-navy);">FFT Spin &amp; Cluster Consensus</h3>
        <p style="color:var(--text-muted); font-size:0.9rem;">
          Contrast restraint-guided <strong>HADDOCK</strong> vs. blind <strong>ClusPro</strong> (<code>PIPER + 2D FFT</code>)
          where <code>9 Å</code> cluster size beats a deep isolated energy spike.
        </p>
        <button class="btn btn-primary" data-go="lab3">Open Lab 3</button>
      </article>

      <article class="panel card-main">
        <span class="badge badge-main">Module 2 · Lab 4</span>
        <h3 style="margin:0.6rem 0 0.3rem; color:var(--bioex-navy);">PBC Box &amp; Integrator Explosion</h3>
        <p style="color:var(--text-muted); font-size:0.9rem;">
          See why molecules split across <strong>Periodic Boundaries</strong>, how <strong>Steepest Descent</strong> clears clashes,
          and why pushing <strong>Δt</strong> past <strong>LINCS</strong> limits blows up Leap-frog MD.
        </p>
        <button class="btn btn-primary" data-go="lab4">Open Lab 4</button>
      </article>

      <article class="panel card-main">
        <span class="badge badge-main">Module 2 · Lab 5</span>
        <h3 style="margin:0.6rem 0 0.3rem; color:var(--bioex-navy);">Ensembles &amp; Trajectory Maths</h3>
        <p style="color:var(--text-muted); font-size:0.9rem;">
          Inspect real <strong>GROMACS</strong> <code>V-rescale</code> vs. <code>Berendsen</code>, <strong>RMSD/RMSF/PCA</strong>,
          <strong>Block Averaging</strong> convergence, and <strong>Metadynamics</strong> barrier escape.
        </p>
        <button class="btn btn-primary" data-go="lab5">Open Lab 5</button>
      </article>
    </div>
  `;

  container.querySelectorAll('[data-go]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.go));
  });
}
