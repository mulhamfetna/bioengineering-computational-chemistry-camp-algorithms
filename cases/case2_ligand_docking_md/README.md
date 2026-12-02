# Case 2 — End-to-End Protein–Ligand Docking & GROMACS MD (`3PTB` Trypsin + `BEN` Benzamidine)

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/mulhamfetna/bioengineering-computational-chemistry-camp-algorithms/blob/main/cases/case2_ligand_docking_md/colab_docking.ipynb)

## Biological System: Bovine Beta-Trypsin (`3PTB`) + Benzamidine (`BEN`)
- **Why this complex:** A 1.7 Å crystal structure (`223` residues) with a well-defined S1 specificity pocket (`Asp189`). Because the experimental ligand coordinates are known (`precomputed/crystal_BEN.pdb`), students can measure **exact heavy-atom RMSD** against crystal truth across Vina experiments!
- **End-to-End Course Link:**
  - **Module 1 (Block 1.2 — Part A):** Compare **AutoDock Vina** (rigid receptor, grid box, `exhaustiveness`, empirical score) vs. **Boltz-2** (joint diffusion co-folding + affinity head) *(+ **AutoDock 4** Further Reading & **Nanoparticle Docking** caveats)*.
  - **Module 2 (Part B):** Take the top docked pose from Part A directly into explicit-solvent **GROMACS MD** equilibration, production, and RMSD/RMSF analysis.

## How to Run (Part A — Docking)
1. **Google Colab (1-Click T4 GPU):** Click the Colab badge above (runs AutoDock Vina + **Boltz-2** co-folding on free T4 GPU, then compares RMSD & affinity outputs).
2. **Ubuntu Local CLI:**
   ```bash
   bash cases/case2_ligand_docking_md/linux_dock.sh
   ```
3. **Web / CLI Guides (`Boltz-2`, `AutoDock 4` Further Reading):** See [`server_guide.md`](./server_guide.md).

## How to Run (Part B — End-to-End GROMACS MD)
[![Open MD In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/mulhamfetna/bioengineering-computational-chemistry-camp-algorithms/blob/main/cases/case2_ligand_docking_md/colab_md.ipynb)

1. **Google Colab (1-Click):** Click the badge above to run `ACPYPE` + `GROMACS` (`EM -> NVT V-rescale -> NPT C-rescale -> MD -> RMSD/RMSF`).
2. **Ubuntu Local CLI:**
   ```bash
   bash cases/case2_ligand_docking_md/linux_md.sh
   ```
