# Case 3 — Protein–Protein Docking (`HADDOCK` vs. `ClusPro` vs. `Boltz-2`)

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/mulhamfetna/bioengineering-computational-chemistry-camp-algorithms/blob/main/cases/case3_protein_protein/colab.ipynb)

## Biological System: Barnase + Barstar (`1BRS`, Chains C & F → `A` & `B`)
- **Why this complex:** Classic textbook protein–protein complex driven by electrostatic complementarity (`Barnase` positive hotspots `Lys27, Arg59, Arg83, Arg87, His102` pairing with `Barstar` negative hotspots `Asp35, Asp39, Glu76`).
- **Key Lesson:** Contrast **data-driven restraint docking (`HADDOCK` AIRs)** vs. **blind exhaustive 70,000-rotation FFT docking (`ClusPro`)** ranked by **cluster size** (`9 Å` radius) rather than a single isolated low-energy spike.

## How to Run
1. **Google Colab (1-Click):** Click the Colab badge above (computes real 2D FFT shape correlation on `1BRS` projections, visualizes `9 Å` cluster consensus vs. single-spike traps in 3D, and includes optional Boltz-2 multimer prediction).
2. **Ubuntu Local CLI:**
   ```bash
   bash cases/case3_protein_protein/linux_run.sh
   ```
3. **Web Servers (`ClusPro 2.0`, `HADDOCK 2.4`):** Step-by-step upload inputs & residue lists in [`server_guide.md`](./server_guide.md).
