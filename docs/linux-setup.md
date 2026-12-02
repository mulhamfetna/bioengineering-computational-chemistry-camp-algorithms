# Linux Local Setup Guide (Ubuntu)

This guide covers setting up your local Ubuntu environment for all code, docking, and MD pipelines in this course.

> **Important Note on Disk & VRAM:**  
> - **AutoDock Vina**, **Open Babel**, **GROMACS (CPU)**, **RDKit**, **OpenMM**, and **MDAnalysis** run smoothly on a standard Ubuntu laptop/desktop.  
> - **AlphaFold2 (ColabFold)** and **Boltz-2** require larger GPU VRAM (typically 12–24+ GB) and multi-GB model weights—use the **1-Click Google Colab Notebooks** for those unless you have a high-VRAM workstation GPU.  
> - **SWISS-MODEL**, **ClusPro**, and **HADDOCK 2.4** run directly via their official web servers (step-by-step input guides are provided in each case folder).

---

## 1. System Packages (`gmx`, `obabel`, `pymol`)

```bash
sudo apt update
sudo apt install -y gromacs openbabel pymol git
```

Verify installation:

```bash
gmx --version
obabel -V
```

## 2. AutoDock Vina (`v1.2.7`)

Download the Linux x86_64 binary from the [AutoDock Vina releases](https://github.com/ccsb-scripps/AutoDock-Vina/releases) (or use an existing local binary), make it executable, and link it into `~/.local/bin`:

```bash
mkdir -p ~/.local/bin
chmod +x ~/vina_1.2.7_linux_x86_64
ln -sf ~/vina_1.2.7_linux_x86_64 ~/.local/bin/vina
vina --version
```

*(Ensure `~/.local/bin` is on your `PATH`.)*

## 3. Python Environment (Bioinformatics & Analysis Stack)

Create a dedicated virtual environment (inheriting Ubuntu's system `numpy`, `scipy`, `matplotlib`, `scikit-learn`, `pymol`, `jupyterlab`, `nbformat`, `requests` if already present, or installing them cleanly):

```bash
python3 -m venv --system-site-packages .venv
source .venv/bin/activate
pip install biopython meeko py3Dmol rdkit vina
```

*(Optional local Python MD / trajectory packages if needed outside GROMACS: `pip install openmm MDAnalysis`. Optional ligand parameterization for GROMACS MD with Amber/GAFF force fields: install `acpype`.)*

## 4. Interactive 3D Portal & Reveal.js Slides (Zero-Build Preview)

`portal/` is pure static HTML/CSS/ES-modules with local vendored `three`, `3Dmol`, and `reveal.js`:

```bash
cd portal
python3 -m http.server 8080
```

Then open `http://localhost:8080` (or `http://localhost:8080/slides/module1-algorithms.html`). Deploy directly to **Cloudflare Pages** by pointing the build output directory to `portal` (no build command needed).
