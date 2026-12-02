# Bioengineering & Computational Chemistry — Algorithms Bootcamp

**Instructor:** Mulham Fetna (Data Scientist)  
**Track:** Bioinformatics Explorer — *Computational Chemistry Training (Module 1 & Module 2)*

This repository hosts the interactive 3D labs, Reveal.js lecture decks (**Main Content** vs. **Further Reading** color-coded), reproducible benchmark pipelines, **1-click Google Colab notebooks**, **Linux local runbooks**, and **Web Server guides** for both live sessions:

1. **Algorithms I (90 min):** *Search algorithms, scoring functions, and how AI models predict structures*
   - Protein Structure Prediction: `SWISS-MODEL` vs. `AlphaFold2` *(+ `MODELLER`)*
   - Protein–Ligand Binding: `AutoDock Vina` vs. `Boltz-2` *(+ `AutoDock 4` + Nanoparticle Docking)*
   - Protein–Protein Docking: `HADDOCK` vs. `ClusPro` vs. `Boltz-2`
2. **Algorithms II (120 min):** *Integrators, thermostats, barostats, and the maths behind the analyses*
   - GROMACS MD Pipeline (Default vs. Alternatives): `PBC` → `Cutoff / PME` → `Minimization` → `Integrators & Δt` → `Constraints` → `Thermostats & Barostats` → `Trajectory Analysis` *(+ `Enhanced Sampling` & `MSM/TICA`)*

---

## Repository Layout

| Path | Purpose |
| :--- | :--- |
| `portal/` | Unified 3D Interactive Web Portal + embedded Reveal.js HTML decks (deployable to Cloudflare Pages) |
| `cases/case1_protein_modelling/` | **Case 1:** Homology vs. AI structure prediction (`SWISS-MODEL`, `AlphaFold2`, `MODELLER`) |
| `cases/case2_ligand_docking_md/` | **Case 2 (End-to-End):** Protein–ligand docking (`Vina`, `Boltz-2`, `AD4`) feeding into GROMACS MD |
| `cases/case3_protein_protein/` | **Case 3:** Protein–protein docking (`HADDOCK`, `ClusPro`, `Boltz-2`) |
| `cases/case4_md_sampling_analysis/` | **Case 4:** Fast conformational MD benchmark (`RMSD`, `RMSF`, `PCA`, `Clustering`, `Block Averaging`, `Enhanced Sampling`) |
| `docs/` | Setup guides for Ubuntu Linux (`docs/linux-setup.md`), Colab, and Web Servers |
| `scripts/` | Data preparation and trajectory-to-JSON helpers for the 3D web portal |

---

## Quick Start

- **Students (No Setup Required):** Open the interactive 3D portal & slides on Cloudflare Pages (or launch any `colab.ipynb` notebook inside `cases/`).
- **Local Ubuntu Execution:** Follow [docs/linux-setup.md](docs/linux-setup.md).
