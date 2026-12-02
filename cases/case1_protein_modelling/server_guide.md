# Case 1 Web Server & Tool Runbook (`SWISS-MODEL`, `AlphaFold2`, `MODELLER`)

## 1. SWISS-MODEL Web Server (Homology Modelling)
1. Go to [https://swissmodel.expasy.org/interactive](https://swissmodel.expasy.org/interactive).
2. Paste the sequence from `inputs/4AKE.fasta` (Chain A, 214 residues).
3. Click **Search for Templates** (observe both `BLAST` and `HHblits` hits—note how both `4AKE` [open] and `1AKE` [closed] appear at ~100% identity).
4. **Experiment for Students:**
   - Build a model using an **apo/open** template (`4AKE`) and another using a **holo/closed** template (`1AKE`).
   - Compare **GMQE** and **QMEANDisCo** scores: both look high quality, yet the pocket differs by >20 Å at the LID!

## 2. AlphaFold2 (`ColabFold` or `AlphaFold Server`)
- **ColabFold (Free T4 GPU):** Open [sokrypton/ColabFold AlphaFold2.ipynb](https://colab.research.google.com/github/sokrypton/ColabFold/blob/main/AlphaFold2.ipynb), paste `4AKE.fasta`, and run.
- **What to Inspect in Output:**
  - Download the `.zip` result and check `*_scores_rank_001_*.json` (loaded inside `colab.ipynb` in this folder).
  - Compare the **`pLDDT`** curve (>90 across domains) against the **`PAE`** matrix (off-diagonal blocks showing uncertainty between CORE, NMP, and LID).

## 3. MODELLER (*Further Reading — Spatial Restraints*)
MODELLER requires a free academic license key (`https://salilab.org/modeller/registration.html`).
Once installed locally or inside Colab, the minimal single-template restraint workflow aligns target vs. template (`align2d`) and runs `AutoModel`:

```python
from modeller import Environ
from modeller.automodel import AutoModel

env = Environ()
a = AutoModel(env, alnfile='adk-4ake.ali', knowns='4AKE_A', sequence='ADK_target')
a.starting_model = 1
a.ending_model = 5
a.make()
```

Compare `DOPE` / objective-function violation across the 5 models to see how simulated annealing explores restraint satisfaction.
