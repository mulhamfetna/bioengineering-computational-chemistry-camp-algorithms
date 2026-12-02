#!/usr/bin/env python3
"""Case 2 Part B: End-to-End GROMACS MD starting from Vina Pose #1 (3PTB Trypsin + BEN Benzamidine)."""

import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CASE2 = ROOT / "cases" / "case2_ligand_docking_md"
PRECOMP = CASE2 / "precomputed"
LIG_GMX = PRECOMP / "ligand_gmx"
MD_PRECOMP = PRECOMP / "md"
WORK = CASE2 / "runs" / "gmx_work"
PORTAL_DATA = ROOT / "portal" / "data"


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


def merge_gro(prot_gro: Path, lig_gro: Path, out_gro: Path) -> None:
    p_lines = prot_gro.read_text().splitlines()
    l_lines = lig_gro.read_text().splitlines()
    p_n = int(p_lines[1].strip())
    l_n = int(l_lines[1].strip())
    p_atoms = p_lines[2 : 2 + p_n]
    l_atoms = l_lines[2 : 2 + l_n]
    box_line = p_lines[2 + p_n]
    merged = [
        "Trypsin + Benzamidine (Vina Pose 1)",
        f"{p_n + l_n:5d}",
        *p_atoms,
        *l_atoms,
        box_line,
    ]
    out_gro.write_text("\n".join(merged) + "\n")


def split_ligand_itp_and_patch_topol(lig_itp: Path, posre_itp: Path, topol_path: Path) -> None:
    text = lig_itp.read_text()
    idx = text.find("[ moleculetype ]")
    assert idx != -1, "Missing [ moleculetype ] in ligand ITP"
    atomtypes_block = text[:idx].strip() + "\n"
    mol_block = (
        text[idx:].strip()
        + "\n\n#ifdef POSRES\n#include \"posre_ben.itp\"\n#endif\n"
    )
    (WORK / "ben_atomtypes.itp").write_text(atomtypes_block)
    (WORK / "ben_mol.itp").write_text(mol_block)
    (WORK / "posre_ben.itp").write_text(posre_itp.read_text())

    top = topol_path.read_text()
    ff_anchor = '#include "amber99sb-ildn.ff/forcefield.itp"'
    tip3p_anchor = '#include "amber99sb-ildn.ff/tip3p.itp"'
    top = top.replace(ff_anchor, f'{ff_anchor}\n\n#include "ben_atomtypes.itp"')
    top = top.replace(tip3p_anchor, f'#include "ben_mol.itp"\n\n{tip3p_anchor}')
    top = top.rstrip() + "\nben_docked          1\n"
    topol_path.write_text(top)


def write_mdp_files() -> None:
    (WORK / "em.mdp").write_text(
        """integrator    = steep
emtol         = 800.0
emstep        = 0.01
nsteps        = 1500
nstenergy     = 20
cutoff-scheme = Verlet
coulombtype   = PME
rcoulomb      = 1.0
rvdw          = 1.0
pbc           = xyz
"""
    )
    (WORK / "nvt.mdp").write_text(
        """define        = -DPOSRES
integrator    = md
dt            = 0.002
nsteps        = 2500
nstxout-compressed = 100
nstenergy     = 100
continuation  = no
constraint_algorithm = lincs
constraints   = h-bonds
cutoff-scheme = Verlet
coulombtype   = PME
rcoulomb      = 1.0
rvdw          = 1.0
tcoupl        = V-rescale
tc-grps       = Protein_UNL Water_and_ions
tau_t         = 0.1 0.1
ref_t         = 300 300
pcoupl        = no
pbc           = xyz
gen_vel       = yes
gen_temp      = 300
"""
    )
    (WORK / "npt.mdp").write_text(
        """define        = -DPOSRES
integrator    = md
dt            = 0.002
nsteps        = 2500
nstxout-compressed = 100
nstenergy     = 100
continuation  = yes
constraint_algorithm = lincs
constraints   = h-bonds
cutoff-scheme = Verlet
coulombtype   = PME
rcoulomb      = 1.0
rvdw          = 1.0
tcoupl        = V-rescale
tc-grps       = Protein_UNL Water_and_ions
tau_t         = 0.1 0.1
ref_t         = 300 300
pcoupl        = C-rescale
pcoupltype    = isotropic
tau_p         = 2.0
ref_p         = 1.0
compressibility = 4.5e-5
refcoord_scaling = com
pbc           = xyz
"""
    )
    (WORK / "md.mdp").write_text(
        """integrator    = md
dt            = 0.002
nsteps        = 7500
nstxout-compressed = 150
nstenergy     = 100
continuation  = yes
constraint_algorithm = lincs
constraints   = h-bonds
cutoff-scheme = Verlet
coulombtype   = PME
rcoulomb      = 1.0
rvdw          = 1.0
tcoupl        = V-rescale
tc-grps       = Protein_UNL Water_and_ions
tau_t         = 0.1 0.1
ref_t         = 300 300
pcoupl        = C-rescale
pcoupltype    = isotropic
tau_p         = 2.0
ref_p         = 1.0
compressibility = 4.5e-5
pbc           = xyz
"""
    )


def main() -> int:
    MD_PRECOMP.mkdir(parents=True, exist_ok=True)
    WORK.mkdir(parents=True, exist_ok=True)
    PORTAL_DATA.mkdir(parents=True, exist_ok=True)

    rec_pdb = PRECOMP / "3PTB_receptor.pdb"
    (WORK / "3PTB_receptor.pdb").write_text(rec_pdb.read_text())
    write_mdp_files()

    print("1/6 Protein topology + merge Vina Mode 1 BEN topology...")
    gmx(["pdb2gmx", "-f", "3PTB_receptor.pdb", "-o", "protein.gro", "-water", "tip3p", "-ff", "amber99sb-ildn", "-ignh"])
    merge_gro(WORK / "protein.gro", LIG_GMX / "ben_GMX.gro", WORK / "complex.gro")
    split_ligand_itp_and_patch_topol(LIG_GMX / "ben_GMX.itp", LIG_GMX / "posre_ben.itp", WORK / "topol.top")

    print("2/6 Box, solvation, and ions...")
    gmx(["editconf", "-f", "complex.gro", "-o", "box.gro", "-c", "-d", "0.9", "-bt", "cubic"])
    gmx(["solvate", "-cp", "box.gro", "-cs", "spc216.gro", "-o", "solv.gro", "-p", "topol.top"])
    gmx(["grompp", "-f", "em.mdp", "-c", "solv.gro", "-p", "topol.top", "-o", "ions.tpr", "-maxwarn", "1"])
    gmx(["genion", "-s", "ions.tpr", "-o", "solv_ions.gro", "-p", "topol.top", "-pname", "NA", "-nname", "CL", "-neutral"], stdin_text="SOL\n")

    print("3/6 Energy Minimization (Steepest Descent)...")
    gmx(["grompp", "-f", "em.mdp", "-c", "solv_ions.gro", "-p", "topol.top", "-o", "em.tpr"])
    gmx(["mdrun", "-deffnm", "em", "-nt", "12"])
    gmx(["energy", "-f", "em.edr", "-o", "em_pot.xvg"], stdin_text="Potential\n0\n")

    # Create custom index group Protein_ben_docked for clean temperature coupling
    gmx(["make_ndx", "-f", "em.gro", "-o", "index.ndx"], stdin_text="1 | 13\nq\n")

    print("4/6 NVT (10 ps, V-rescale) & NPT (10 ps, C-rescale)...")
    gmx(["grompp", "-f", "nvt.mdp", "-c", "em.gro", "-r", "em.gro", "-p", "topol.top", "-n", "index.ndx", "-o", "nvt.tpr"])
    gmx(["mdrun", "-deffnm", "nvt", "-nt", "12"])
    gmx(["energy", "-f", "nvt.edr", "-o", "nvt_temp.xvg"], stdin_text="Temperature\n0\n")

    gmx(["grompp", "-f", "npt.mdp", "-c", "nvt.gro", "-r", "nvt.gro", "-t", "nvt.cpt", "-p", "topol.top", "-n", "index.ndx", "-o", "npt.tpr"])
    gmx(["mdrun", "-deffnm", "npt", "-nt", "12"])
    gmx(["energy", "-f", "npt.edr", "-o", "npt_press.xvg"], stdin_text="Pressure\n0\n")

    print("5/6 Production MD (20 ps, dt=2 fs, LINCS, PME)...")
    gmx(["grompp", "-f", "md.mdp", "-c", "npt.gro", "-t", "npt.cpt", "-p", "topol.top", "-n", "index.ndx", "-o", "md.tpr"])
    gmx(["mdrun", "-deffnm", "md", "-nt", "12"])

    print("6/6 Post-processing (PBC fix, RMSD, RMSF)...")
    gmx(["trjconv", "-s", "md.tpr", "-f", "md.xtc", "-o", "complex_fixed.pdb", "-n", "index.ndx", "-pbc", "mol", "-center"], stdin_text="Protein\nProtein_UNL\n")
    gmx(["rms", "-s", "md.tpr", "-f", "complex_fixed.pdb", "-o", "rmsd_backbone.xvg", "-tu", "ps"], stdin_text="Backbone\nBackbone\n")
    gmx(["rmsf", "-s", "md.tpr", "-f", "complex_fixed.pdb", "-o", "rmsf.xvg", "-res"], stdin_text="Backbone\n")

    for fname in ["em_pot.xvg", "nvt_temp.xvg", "npt_press.xvg", "rmsd_backbone.xvg", "rmsf.xvg"]:
        (MD_PRECOMP / fname).write_text((WORK / fname).read_text())

    em_x, em_y = parse_xvg(MD_PRECOMP / "em_pot.xvg")
    tv_x, tv_y = parse_xvg(MD_PRECOMP / "nvt_temp.xvg")
    pr_x, pr_y = parse_xvg(MD_PRECOMP / "npt_press.xvg")
    rms_x, rms_y = parse_xvg(MD_PRECOMP / "rmsd_backbone.xvg")
    rmsf_x, rmsf_y = parse_xvg(MD_PRECOMP / "rmsf.xvg")

    payload = {
        "meta": {"complex": "3PTB Beta-Trypsin + BEN (Vina Pose 1 -> ACPYPE GAFF2 -> GROMACS 2025.4)"},
        "em": {"step": em_x, "potential_kj": em_y},
        "nvt": {"time_ps": tv_x, "temp_k": tv_y},
        "npt": {"time_ps": pr_x, "press_bar": pr_y},
        "rmsd": {"time_ps": rms_x, "nm": rms_y},
        "rmsf": {"res": rmsf_x, "nm": rmsf_y},
    }
    (PORTAL_DATA / "case2_md.json").write_text(json.dumps(payload))
    print(f"Case 2 Part B MD complete! Final backbone RMSD: {rms_y[-1]:.3f} nm")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
