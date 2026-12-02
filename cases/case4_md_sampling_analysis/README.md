# Case 4 — MD Setup, Ensembles, Analysis Maths & Enhanced Sampling (`1L2Y` Trp-cage)

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/mulhamfetna/bioengineering-computational-chemistry-camp-algorithms/blob/main/cases/case4_md_sampling_analysis/colab.ipynb)

## Biological System: Trp-cage Miniprotein (`1L2Y`, 20 residues)
- **Why this system:** Compact 20-residue miniprotein (~8,300 atoms solvated in TIP3P water) that runs complete GROMACS minimization, `V-rescale` vs. `Berendsen` thermostat comparison, `C-rescale` barostat equilibration, production MD (`LINCS`, `PME`, `dt = 2 fs`), intentional `dt = 6 fs` instability check, `RMSD`, `RMSF`, and `PCA` cleanly in ~1–2 minutes on CPU.
- **Course Coverage (Module 2 — `Algorithms II`):**
  - **Main Content:** `PBC`, `Verlet Cutoff + PME`, `Steepest Descent`, `Leap-frog + Δt`, `LINCS + SETTLE`, `V-rescale` vs. `Berendsen`, `C-rescale` vs. `Parrinello–Rahman`, `RMSD`, `RMSF`, `Clustering`, `PCA`, `Block Averaging`.
  - **Further Reading (Purple):** `Umbrella Sampling + WHAM`, `Metadynamics`, `REMD`, `Steered MD`, `FEP / TI`, `MSM / TICA`.

## How to Run
1. **Google Colab (1-Click):** Click the Colab badge above (installs GROMACS cleanly, runs `1L2Y`, plots `V-rescale` vs. `Berendsen` temperature spread, `RMSD`, `RMSF`, `PCA`, and `Block Averaging`).
2. **Ubuntu Local CLI:**
   ```bash
   bash cases/case4_md_sampling_analysis/linux_run.sh
   ```
