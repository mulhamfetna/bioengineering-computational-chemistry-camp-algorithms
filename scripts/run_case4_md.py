#!/usr/bin/env python3
"""Run real GROMACS MD benchmarks on Case 4 (1L2Y Trp-cage) for Modules 2.1-2.4 & Lab 4/5."""

import json
import subprocess
from pathlib import Path
import numpy as np
from Bio.PDB import PDBIO, PDBParser, Select

ROOT = Path(__file__).resolve().parents[1]
CASE4 = ROOT / "cases" / "case4_md_sampling_analysis"
INPUTS = CASE4 / "inputs"
PRECOMP = CASE4 / "precomputed"
WORK = CASE4 / "runs" / "gmx_work"
PORTAL_DATA = ROOT / "portal" / "data"


class Model1Select(Select):
    def accept_model(self, model):
        return model.id == 0

    def accept_residue(self, residue):
        return residue.id[0] == " "


def gmx(args: list[str], stdin_text: str | None = None, check: bool = True) -> subprocess.CompletedProcess:
    cmd = ["gmx"] + args
    res = subprocess.run(cmd, cwd=WORK, input=stdin_text, text=True, capture_output=True)
    if check and res.returncode != 0:
        raise RuntimeError(f"Command failed: {' '.join(cmd)}\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}")
    return res


def parse_xvg(path: Path) -> tuple[list[float], list[float]]:
    xs, ys = [], []
    for line in path.read_text().splitlines():
        s = line.strip()
        if not s or s.startswith(("#", "@")):
            continue
        parts = s.split()
        xs.append(float(parts[0]))
        ys.append(float(parts[1]))
    return xs, ys


def write_mdp_files() -> None:
    (WORK / "em.mdp").write_text(
        """integrator  = steep
emtol       = 500.0
emstep      = 0.01
nsteps      = 2000
nstenergy   = 20
cutoff-scheme = Verlet
coulombtype = PME
rcoulomb    = 1.0
rvdw        = 1.0
pbc         = xyz
"""
    )
    (WORK / "nvt.mdp").write_text(
        """integrator  = md
dt          = 0.002
nsteps      = 10000
nstxout-compressed = 500
nstenergy   = 100
continuation = no
constraint_algorithm = lincs
constraints = h-bonds
cutoff-scheme = Verlet
coulombtype = PME
rcoulomb    = 1.0
rvdw        = 1.0
tcoupl      = V-rescale
tc-grps     = Protein Non-Protein
tau_t       = 0.1     0.1
ref_t       = 300     300
pcoupl      = no
pbc         = xyz
gen_vel     = yes
gen_temp    = 300
"""
    )
    (WORK / "nvt_berendsen.mdp").write_text(
        """integrator  = md
dt          = 0.002
nsteps      = 10000
nstenergy   = 100
continuation = no
constraint_algorithm = lincs
constraints = h-bonds
cutoff-scheme = Verlet
coulombtype = PME
rcoulomb    = 1.0
rvdw        = 1.0
tcoupl      = Berendsen
tc-grps     = Protein Non-Protein
tau_t       = 0.1     0.1
ref_t       = 300     300
pcoupl      = no
pbc         = xyz
gen_vel     = yes
gen_temp    = 300
"""
    )
    (WORK / "npt.mdp").write_text(
        """integrator  = md
dt          = 0.002
nsteps      = 10000
nstxout-compressed = 500
nstenergy   = 100
continuation = yes
constraint_algorithm = lincs
constraints = h-bonds
cutoff-scheme = Verlet
coulombtype = PME
rcoulomb    = 1.0
rvdw        = 1.0
tcoupl      = V-rescale
tc-grps     = Protein Non-Protein
tau_t       = 0.1     0.1
ref_t       = 300     300
pcoupl      = C-rescale
pcoupltype  = isotropic
tau_p       = 2.0
ref_p       = 1.0
compressibility = 4.5e-5
refcoord_scaling = com
pbc         = xyz
"""
    )
    (WORK / "md.mdp").write_text(
        """integrator  = md
dt          = 0.002
nsteps      = 50000
nstxout-compressed = 500
nstenergy   = 500
continuation = yes
constraint_algorithm = lincs
constraints = h-bonds
cutoff-scheme = Verlet
coulombtype = PME
rcoulomb    = 1.0
rvdw        = 1.0
tcoupl      = V-rescale
tc-grps     = Protein Non-Protein
tau_t       = 0.1     0.1
ref_t       = 300     300
pcoupl      = C-rescale
pcoupltype  = isotropic
tau_p       = 2.0
ref_p       = 1.0
compressibility = 4.5e-5
pbc         = xyz
"""
    )
    # Deliberate dt=0.006 (6 fs) instability demo
    (WORK / "md_bad_dt.mdp").write_text(
        """integrator  = md
dt          = 0.006
nsteps      = 500
nstenergy   = 10
continuation = yes
constraint_algorithm = lincs
constraints = none
cutoff-scheme = Verlet
coulombtype = PME
rcoulomb    = 1.0
rvdw        = 1.0
tcoupl      = no
pcoupl      = no
pbc         = xyz
"""
    )


def main() -> int:
    PRECOMP.mkdir(parents=True, exist_ok=True)
    WORK.mkdir(parents=True, exist_ok=True)
    PORTAL_DATA.mkdir(parents=True, exist_ok=True)

    # Extract Model 1 of 1L2Y
    s = PDBParser(QUIET=True).get_structure("1L2Y", str(INPUTS / "1L2Y.pdb"))
    io = PDBIO()
    io.set_structure(s)
    io.save(str(WORK / "1l2y_m1.pdb"), Model1Select())

    write_mdp_files()

    print("1/6 pdb2gmx + editconf + solvate + genion...")
    gmx(["pdb2gmx", "-f", "1l2y_m1.pdb", "-o", "processed.gro", "-water", "tip3p", "-ff", "amber99sb-ildn", "-ignh"])
    gmx(["editconf", "-f", "processed.gro", "-o", "box.gro", "-c", "-d", "1.0", "-bt", "cubic"])
    gmx(["solvate", "-cp", "box.gro", "-cs", "spc216.gro", "-o", "solv.gro", "-p", "topol.top"])
    gmx(["grompp", "-f", "em.mdp", "-c", "solv.gro", "-p", "topol.top", "-o", "ions.tpr", "-maxwarn", "1"])
    gmx(["genion", "-s", "ions.tpr", "-o", "solv_ions.gro", "-p", "topol.top", "-pname", "NA", "-nname", "CL", "-neutral"], stdin_text="SOL\n")

    print("2/6 Energy Minimization (Steepest Descent)...")
    gmx(["grompp", "-f", "em.mdp", "-c", "solv_ions.gro", "-p", "topol.top", "-o", "em.tpr"])
    gmx(["mdrun", "-v", "-deffnm", "em", "-nt", "12"])
    gmx(["energy", "-f", "em.edr", "-o", "em_pot.xvg"], stdin_text="Potential\n0\n")

    print("3/6 NVT V-rescale vs Berendsen (20 ps)...")
    gmx(["grompp", "-f", "nvt.mdp", "-c", "em.gro", "-r", "em.gro", "-p", "topol.top", "-o", "nvt.tpr"])
    gmx(["mdrun", "-deffnm", "nvt", "-nt", "12"])
    gmx(["energy", "-f", "nvt.edr", "-o", "nvt_vrescale_temp.xvg"], stdin_text="Temperature\n0\n")

    gmx(["grompp", "-f", "nvt_berendsen.mdp", "-c", "em.gro", "-r", "em.gro", "-p", "topol.top", "-o", "nvt_ber.tpr", "-maxwarn", "1"])
    gmx(["mdrun", "-deffnm", "nvt_ber", "-nt", "12"])
    gmx(["energy", "-f", "nvt_ber.edr", "-o", "nvt_berendsen_temp.xvg"], stdin_text="Temperature\n0\n")

    print("4/6 NPT C-rescale (20 ps)...")
    gmx(["grompp", "-f", "npt.mdp", "-c", "nvt.gro", "-r", "nvt.gro", "-t", "nvt.cpt", "-p", "topol.top", "-o", "npt.tpr"])
    gmx(["mdrun", "-deffnm", "npt", "-nt", "12"])
    gmx(["energy", "-f", "npt.edr", "-o", "npt_press.xvg"], stdin_text="Pressure\n0\n")

    print("5/6 Production MD (100 ps, dt=2 fs, LINCS, PME)...")
    gmx(["grompp", "-f", "md.mdp", "-c", "npt.gro", "-t", "npt.cpt", "-p", "topol.top", "-o", "md.tpr"])
    gmx(["mdrun", "-deffnm", "md", "-nt", "12"])

    # Deliberate dt=6 fs explosion test (check=False because it is expected to blow up!)
    gmx(["grompp", "-f", "md_bad_dt.mdp", "-c", "npt.gro", "-p", "topol.top", "-o", "bad_dt.tpr", "-maxwarn", "2"])
    bad_res = gmx(["mdrun", "-deffnm", "bad_dt", "-nt", "12"], check=False)
    print("Bad dt=6 fs exit code:", bad_res.returncode)

    print("6/6 Post-processing (PBC fix, RMSD, RMSF, PCA, Clustering)...")
    # Raw unwrapped vs fixed PBC trajectory (100 frames)
    gmx(["trjconv", "-s", "md.tpr", "-f", "md.xtc", "-o", "trj_fixed.pdb", "-pbc", "mol", "-center"], stdin_text="Protein\nProtein\n")
    gmx(["rms", "-s", "md.tpr", "-f", "trj_fixed.pdb", "-o", "rmsd.xvg", "-tu", "ps"], stdin_text="Backbone\nBackbone\n")
    gmx(["rmsf", "-s", "md.tpr", "-f", "trj_fixed.pdb", "-o", "rmsf.xvg", "-res"], stdin_text="Backbone\n")
    gmx(["covar", "-s", "md.tpr", "-f", "trj_fixed.pdb", "-o", "eigenval.xvg", "-v", "eigenvec.trr"], stdin_text="Backbone\nBackbone\n")
    gmx(["anaeig", "-v", "eigenvec.trr", "-f", "trj_fixed.pdb", "-s", "md.tpr", "-first", "1", "-last", "2", "-proj", "pca_proj.xvg"], stdin_text="Backbone\nBackbone\n")

    # Copy curated outputs to precomputed/
    for fname in ["em_pot.xvg", "nvt_vrescale_temp.xvg", "nvt_berendsen_temp.xvg", "npt_press.xvg", "rmsd.xvg", "rmsf.xvg", "pca_proj.xvg", "trj_fixed.pdb"]:
        (PRECOMP / fname).write_text((WORK / fname).read_text())

    # Build lightweight JSON for Lab 4 & Lab 5
    em_x, em_y = parse_xvg(PRECOMP / "em_pot.xvg")
    tv_x, tv_y = parse_xvg(PRECOMP / "nvt_vrescale_temp.xvg")
    tb_x, tb_y = parse_xvg(PRECOMP / "nvt_berendsen_temp.xvg")
    pr_x, pr_y = parse_xvg(PRECOMP / "npt_press.xvg")
    rms_x, rms_y = parse_xvg(PRECOMP / "rmsd.xvg")
    rmsf_x, rmsf_y = parse_xvg(PRECOMP / "rmsf.xvg")

    # Parse PCA 2D projection (PC1 vs PC2 separated by '&')
    pc1, pc2 = [], []
    cur = 1
    for line in (PRECOMP / "pca_proj.xvg").read_text().splitlines():
        s = line.strip()
        if s == "&":
            cur = 2
            continue
        if not s or s.startswith(("#", "@")):
            continue
        vals = s.split()
        if cur == 1:
            pc1.append(float(vals[1]))
        else:
            pc2.append(float(vals[1]))

    # Downsample trj_fixed.pdb to ~25 evenly spaced frames for lightweight web delivery
    raw_models = (PRECOMP / "trj_fixed.pdb").read_text().split("ENDMDL")
    models = [m.strip() + "\nENDMDL\n" for m in raw_models if "ATOM" in m]
    stride = max(1, len(models) // 25)
    slim_pdb = "".join(models[::stride][:25])

    payload = {
        "meta": {
            "system": "1L2Y Trp-cage miniprotein (20 residues, Amber99SB-ILDN + TIP3P, GROMACS 2025.4)",
            "bad_dt_returncode": bad_res.returncode,
            "bad_dt_snippet": (bad_res.stderr or bad_res.stdout)[-400:],
            "vrescale_temp_std": round(float(np.std(tv_y[10:])), 2),
            "berendsen_temp_std": round(float(np.std(tb_y[10:])), 2),
        },
        "em": {"step": em_x, "potential_kj": em_y},
        "nvt_vrescale": {"time_ps": tv_x, "temp_k": tv_y},
        "nvt_berendsen": {"time_ps": tb_x, "temp_k": tb_y},
        "npt_pressure": {"time_ps": pr_x, "press_bar": pr_y},
        "rmsd": {"time_ps": rms_x, "nm": rms_y},
        "rmsf": {"res": rmsf_x, "nm": rmsf_y},
        "pca": {"pc1": pc1, "pc2": pc2},
        "pdb_frames_text": slim_pdb,
    }
    (PORTAL_DATA / "case4_gmx.json").write_text(json.dumps(payload))
    print(f"Case 4 complete! JSON size: {(PORTAL_DATA / 'case4_gmx.json').stat().st_size // 1024} KB")
    print(f"Temp std (K): V-rescale={payload['meta']['vrescale_temp_std']} vs Berendsen={payload['meta']['berendsen_temp_std']}")
    print(f"Final RMSD: {rms_y[-1]:.3f} nm | Bad dt=6fs exit: {bad_res.returncode}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
