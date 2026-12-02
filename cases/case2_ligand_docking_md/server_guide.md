# Case 2 Guide: `AutoDock Vina`, `Boltz-2`, `AutoDock 4` & Nanoparticle Caveats

## 1. AutoDock Vina (`v1.2.7`) Local Command Reference
After preparing `receptor.pdbqt` (rigid receptor) and `ligand_BEN.pdbqt` (`pH 7.4` protonated via Open Babel or Meeko):

```bash
vina --receptor precomputed/receptor.pdbqt \
     --ligand precomputed/ligand_BEN.pdbqt \
     --center_x -1.76 --center_y 14.46 --center_z 16.92 \
     --size_x 16 --size_y 16 --size_z 16 \
     --exhaustiveness 8 --num_modes 9 --seed 42 \
     --out precomputed/vina_good.pdbqt
```

### Pedagogical Experiments Included in `linux_dock.sh` & Lab 2
1. **Focused Pocket (`16×16×16 Å`, `exhaustiveness=8`):** Reliably hits `< 0.5 Å` RMSD to crystal `BEN`.
2. **Misplaced Box (`14×14×14 Å` shifted off-pocket):** Vina still returns negative scores (~`-4.5 kcal/mol`) ~17 Å away from the pocket—proving a negative score does **not** mean valid binding if your grid box missed the pocket!
3. **Large Blind Box (`55×55×55 Å`, `exhaustiveness=1` vs. `16`, `seed=4`):** With `exhaustiveness=1`, the search misses the true pocket; raising `exhaustiveness=16` rescues the search without changing the scoring equation.

---

## 2. Boltz-2 (Diffusion Co-Folding — Run in `colab_docking.ipynb`)
Because Boltz-2 needs ~12–16 GB GPU VRAM for full protein+ligand MSA/diffusion inference, run it in **`colab_docking.ipynb`** (T4 GPU) using a minimal YAML input:

```yaml
version: 1
sequences:
  - protein:
      id: A
      sequence: IVGGYTCGANTVPYQVSLNSGYHFCGGSLINSQWVVSAAHCYKSGIQVRLGEDNINVVEGNEQFISASKSIVHPSYNSNTLNNDIMLIKLKSAASLNSRVASISLPTSCASAGTQCLISGWGNTKSSGTSYPDVLKCLKAPILSDSSCKSAYPGQITSNMFCAGYLEGGKDSCQGDSGGPVVCSGKLQGIVSWGSGCAQKNKPGVYTKVCNYVSWIKQTIASN
  - ligand:
      id: B
      smiles: 'NC(=[NH2+])c1ccccc1'
properties:
  - affinity:
      binder: B
```

Command inside Colab:
```bash
boltz predict trypsin_ben.yaml --use_msa_server
```
Compare Boltz-2's `confidence_score` / `iptm` and predicted affinity against Vina's `-6.1 kcal/mol` pose landscape.

---

## 3. AutoDock 4 (*Further Reading — Lamarckian GA + `AutoGrid`*)
Unlike Vina, AutoDock 4 separates **grid map generation (`autogrid4`)** from **Lamarckian Genetic Algorithm search (`autodock4`)**:
1. Prepare `.gpf` (grid parameter file listing `A`, `C`, `N`, `NA`, `OA`, `HD`, `e`, `d` maps) and run `autogrid4 -p receptor.gpf -l receptor.glg`.
2. Prepare `.dpf` (docking parameter file with `ga_run 10`, `ga_pop_size 150`, `ga_num_evals 2500000`) and run `autodock4 -p dock.dpf -l dock.dlg`.

---

## 4. Nanoparticle Docking Warning (When Using Vina)
- Vina's empirical weights were fitted on **small organic molecules** (~150–600 Da).
- Rigid nanoparticles (`N_rot ≈ 0`) have **zero torsional penalty** and huge contact surface area, artificially inflating negative scores while omitting **surface charge screening, hydration shells, and protein corona physics**.
- Use Vina only to explore **steric surface complementarity**, never to report quantitative binding free energy ($\Delta G$).
