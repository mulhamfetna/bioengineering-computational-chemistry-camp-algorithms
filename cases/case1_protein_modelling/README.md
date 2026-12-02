# Case 1 — Protein Modelling (`SWISS-MODEL` vs. `AlphaFold2` + `MODELLER`)

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/mulhamfetna/bioengineering-computational-chemistry-camp-algorithms/blob/main/cases/case1_protein_modelling/colab.ipynb)

## Biological System: *E. coli* Adenylate Kinase (`4AKE` Open vs. `1AKE` Closed)
- **Length:** `214` residues (100% identical sequence)
- **Key Lesson:** Two crystal structures with identical sequence and locally high quality differ by **`7.13 Å` global Cα RMSD** (`1.55 Å` across the rigid CORE domain, up to **`23.95 Å`** shift in the mobile LID domain).
- Shows students why **SWISS-MODEL** inherits template conformational bias and why **AlphaFold2** requires checking **`PAE`** (inter-domain uncertainty) alongside **`pLDDT`** (local accuracy) before docking.

## How to Run
1. **Google Colab (1-Click):** Click the Colab badge above (inspects `4AKE` vs `1AKE` in 3D, computes domain shifts, and preps FASTA + links to run ColabFold/AlphaFold2).
2. **Ubuntu Local CLI:**
   ```bash
   bash cases/case1_protein_modelling/linux_run.sh
   ```
3. **Web Servers (`SWISS-MODEL`, `AlphaFold Server`, `MODELLER`):** Follow [`server_guide.md`](./server_guide.md).
