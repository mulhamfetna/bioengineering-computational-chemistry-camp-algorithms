export function renderHome(container, navigate) {
  container.innerHTML = `
    <section class="panel" style="margin-bottom: 1.25rem;">
      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:1rem; align-items:center;">
        <div>
          <span class="badge badge-main">Main Content = Live Session</span>
          <span class="badge badge-further" style="margin-left:0.4rem;">Further Reading = Self-Paced Deep Dive</span>
          <h1 style="margin:0.65rem 0 0.35rem; font-size:1.65rem;">Computational Chemistry Algorithms — Interactive 3D Portal</h1>
          <p style="margin:0; color:var(--text-muted); max-width:78ch;">
            Built for bioinformatics specialists without a heavy CS background. Explore why tools give different answers
            for the same complex (<strong>Module 1: Tool Choice &amp; Trust</strong>) and how default MD parameters govern
            molecular trajectories (<strong>Module 2: GROMACS Algorithms &amp; Analysis</strong>).
          </p>
        </div>
        <div style="display:flex; gap:0.6rem; flex-wrap:wrap;">
          <a class="btn btn-primary" href="./slides/module1-algorithms.html">Launch Algorithms I Slides</a>
          <a class="btn btn-secondary" href="./slides/module2-algorithms.html">Launch Algorithms II Slides</a>
        </div>
      </div>
    </section>

    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(290px, 1fr)); gap:1rem;">
      <article class="panel card-main">
        <span class="badge badge-main">Module 1 · Lab 1</span>
        <h3 style="margin:0.6rem 0 0.3rem;">Protein Modelling Detective</h3>
        <p style="color:var(--text-muted); font-size:0.9rem;">
          Compare template copying (<strong>SWISS-MODEL</strong>) vs. evolutionary deep learning (<strong>AlphaFold2</strong>),
          and learn why <strong>PAE</strong> matters more than <strong>pLDDT</strong> before docking.
        </p>
        <button class="btn btn-primary" data-go="lab1">Open Lab 1</button>
      </article>

      <article class="panel card-main">
        <span class="badge badge-main">Module 1 · Lab 2</span>
        <h3 style="margin:0.6rem 0 0.3rem;">Docking Box &amp; Scoring Trap</h3>
        <p style="color:var(--text-muted); font-size:0.9rem;">
          Experiment with <strong>AutoDock Vina</strong> search walkers, grid-box placement, <code>exhaustiveness</code>,
          and contrast pose search against <strong>Boltz-2</strong> diffusion co-folding.
        </p>
        <button class="btn btn-primary" data-go="lab2">Open Lab 2</button>
      </article>

      <article class="panel card-main">
        <span class="badge badge-main">Module 1 · Lab 3</span>
        <h3 style="margin:0.6rem 0 0.3rem;">FFT Spin &amp; Cluster Consensus</h3>
        <p style="color:var(--text-muted); font-size:0.9rem;">
          Contrast restraint-guided docking (<strong>HADDOCK</strong>) vs. blind exhaustive FFT search (<strong>ClusPro</strong>)
          where cluster size beats a deep isolated energy spike.
        </p>
        <button class="btn btn-primary" data-go="lab3">Open Lab 3</button>
      </article>

      <article class="panel card-main">
        <span class="badge badge-main">Module 2 · Lab 4</span>
        <h3 style="margin:0.6rem 0 0.3rem;">PBC Box &amp; Integrator Explosion</h3>
        <p style="color:var(--text-muted); font-size:0.9rem;">
          See why molecules look "broken" across <strong>Periodic Boundaries</strong>, how <strong>Steepest Descent</strong>
          clears clashes, and why pushing <strong>Δt</strong> past <strong>LINCS</strong> limits blows up Leap-frog MD.
        </p>
        <button class="btn btn-primary" data-go="lab4">Open Lab 4</button>
      </article>

      <article class="panel card-main">
        <span class="badge badge-main">Module 2 · Lab 5</span>
        <h3 style="margin:0.6rem 0 0.3rem;">Ensembles &amp; Trajectory Maths</h3>
        <p style="color:var(--text-muted); font-size:0.9rem;">
          Contrast <strong>Berendsen</strong> vs. <strong>V-rescale</strong> / <strong>Parrinello–Rahman</strong>, explore
          <strong>RMSD, RMSF, PCA, Block Averaging</strong>, and escape wells with <strong>Metadynamics</strong>.
        </p>
        <button class="btn btn-primary" data-go="lab5">Open Lab 5</button>
      </article>
    </div>
  `;

  container.querySelectorAll('[data-go]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.go));
  });
}
