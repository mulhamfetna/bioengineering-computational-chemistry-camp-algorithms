# Case 3 Web Server Runbook (`ClusPro 2.0` & `HADDOCK 2.4`)

Clean separated PDB files are ready inside `precomputed/`:
- Receptor (`Barnase`, Chain A, 108 residues): `precomputed/barnase_A.pdb`
- Ligand (`Barstar`, Chain B, 89 residues): `precomputed/barstar_B.pdb`

---

## 1. ClusPro 2.0 (Blind Exhaustive FFT + Cluster Consensus)
1. Go to [https://cluspro.bu.edu](https://cluspro.bu.edu).
2. Upload **`barnase_A.pdb`** as **Receptor** and **`barstar_B.pdb`** as **Ligand** (leave *Attraction/Repulsion* empty for blind docking).
3. Submit job (`PIPER` evaluates ~70,000 rotations × all FFT translations and scores with `DARS`).
4. **What to Inspect in Results:**
   - Compare **Cluster 0** (largest member count inside `9 Å` greedy radius) vs. the **Lowest Energy** single member.
   - Check the **Balanced** vs. **Electrostatic-favored** coefficient tabs (Barnase–Barstar is strongly electrostatic!).

---

## 2. HADDOCK 2.4 (Data-Driven Docking with `AIRs`)
1. Go to [https://wenmr.science.uu.nl/haddock2.4](https://wenmr.science.uu.nl/haddock2.4).
2. **Molecule 1:** Upload `precomputed/barnase_A.pdb` (Chain `A`).
   - **Active residues (valid hotspots):** `27, 59, 83, 87, 102`
   - Tick *"Automatically define passive residues around active residues"*.
3. **Molecule 2:** Upload `precomputed/barstar_B.pdb` (Chain `B`).
   - **Active residues (valid hotspots):** `29, 35, 39, 44, 76`
   - Tick *"Automatically define passive residues"*.
4. **Garbage-In Experiment (Compare Failure Mode):** Run a second job entering wrong distant residues on Barnase (e.g., `10, 12, 14`)—notice how `AIR` penalties pull Barstar onto the wrong face across `it0` → `it1` → water refinement!
