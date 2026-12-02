#!/usr/bin/env python3
"""Prepare Case 2 (3PTB Beta-Trypsin + BEN Benzamidine) receptor/ligand, run Vina 1.2.7, and export Lab 2 JSON."""

import json
import re
import subprocess
from pathlib import Path
import numpy as np
from Bio.PDB import PDBIO, PDBParser, Select

ROOT = Path(__file__).resolve().parents[1]
CASE2 = ROOT / "cases" / "case2_ligand_docking_md"
INPUTS = CASE2 / "inputs"
PRECOMP = CASE2 / "precomputed"
PORTAL_DATA = ROOT / "portal" / "data"


class ReceptorSelect(Select):
    def accept_chain(self, chain):
        return chain.id == "A"

    def accept_residue(self, residue):
        return residue.id[0] == " "


class LigandSelect(Select):
    def accept_chain(self, chain):
        return chain.id == "A"

    def accept_residue(self, residue):
        return residue.resname.strip() == "BEN"


def run_cmd(cmd: list[str]) -> str:
    res = subprocess.run(cmd, check=True, capture_output=True, text=True)
    return res.stdout + res.stderr


AD_TO_ELEM = {"A": "C", "NA": "N", "NS": "N", "OA": "O", "OS": "O", "SA": "S", "HD": "H", "HS": "H"}


def parse_pdbqt_models(pdbqt_text: str) -> list[dict]:
    models = []
    current_lines = []
    current_aff = None
    mode_idx = 0
    for line in pdbqt_text.splitlines():
        if line.startswith("MODEL"):
            current_lines = []
            current_aff = None
            mode_idx += 1
        elif line.startswith("REMARK VINA RESULT:"):
            parts = line.split()
            current_aff = float(parts[3])
        elif line.startswith(("ATOM", "HETATM")):
            raw_type = line[77:79].strip().upper()
            atom_name = re.sub(r"[^A-Za-z]", "", line[12:16].strip())
            elem = AD_TO_ELEM.get(raw_type, raw_type if raw_type in {"C", "N", "O", "S", "P", "F", "CL", "BR", "I", "H"} else atom_name[:1].upper())
            # Standard PDB atom/hetatm line with true element for 3Dmol.js and RMSD
            pdb_line = f"HETATM{line[6:17]}BEN A   1{line[26:66]}          {elem:>2}"
            current_lines.append(pdb_line)
        elif line.startswith("ENDMDL"):
            models.append(
                {
                    "mode": mode_idx,
                    "affinity_kcal": current_aff,
                    "pdb": "\n".join(current_lines) + "\nEND\n",
                }
            )
    return models


def extract_heavy_coords(pdb_text: str) -> tuple[list[str], np.ndarray]:
    elems, coords = [], []
    for line in pdb_text.splitlines():
        if line.startswith(("ATOM", "HETATM")):
            atom_name = line[12:16].strip()
            elem = line[76:78].strip() or re.sub(r"[^A-Za-z]", "", atom_name)[:1]
            if elem.upper().startswith("H"):
                continue
            x = float(line[30:38])
            y = float(line[38:46])
            z = float(line[46:54])
            elems.append(elem.upper())
            coords.append([x, y, z])
    return elems, np.array(coords, dtype=float)


def heavy_atom_rmsd_nearest_same_elem(ref_pdb: str, probe_pdb: str) -> float:
    """Symmetry-safe RMSD for small ligands by matching nearest heavy atoms of the same element."""
    ref_e, ref_c = extract_heavy_coords(ref_pdb)
    prb_e, prb_c = extract_heavy_coords(probe_pdb)
    if len(ref_c) != len(prb_c) or len(ref_c) == 0:
        return 99.9
    # Hungarian / greedy minimum-cost matching per element handles symmetric phenyl/amidinium flips
    from scipy.optimize import linear_sum_assignment

    sq_dists = []
    for el in set(ref_e):
        r_pts = ref_c[[i for i, e in enumerate(ref_e) if e == el]]
        p_pts = prb_c[[i for i, e in enumerate(prb_e) if e == el]]
        if len(r_pts) != len(p_pts):
            return 99.9
        cost = np.sum((r_pts[:, None, :] - p_pts[None, :, :]) ** 2, axis=-1)
        ri, ci = linear_sum_assignment(cost)
        sq_dists.extend(cost[ri, ci].tolist())
    return float(np.sqrt(np.mean(sq_dists)))


def run_vina_case(
    receptor_pdbqt: Path,
    ligand_pdbqt: Path,
    out_pdbqt: Path,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    exhaustiveness: int,
    seed: int = 42,
    crystal_pdb: str = "",
) -> list[dict]:
    run_cmd(
        [
            "vina",
            "--receptor",
            str(receptor_pdbqt),
            "--ligand",
            str(ligand_pdbqt),
            "--center_x",
            f"{center[0]:.3f}",
            "--center_y",
            f"{center[1]:.3f}",
            "--center_z",
            f"{center[2]:.3f}",
            "--size_x",
            f"{size[0]:.1f}",
            "--size_y",
            f"{size[1]:.1f}",
            "--size_z",
            f"{size[2]:.1f}",
            "--exhaustiveness",
            str(exhaustiveness),
            "--num_modes",
            "9",
            "--seed",
            str(seed),
            "--out",
            str(out_pdbqt),
        ]
    )
    poses = parse_pdbqt_models(out_pdbqt.read_text())
    for p in poses:
        p["rmsd_vs_crystal"] = round(heavy_atom_rmsd_nearest_same_elem(crystal_pdb, p["pdb"]), 2)
    return poses


def main() -> int:
    PRECOMP.mkdir(parents=True, exist_ok=True)
    PORTAL_DATA.mkdir(parents=True, exist_ok=True)

    parser = PDBParser(QUIET=True)
    struct = parser.get_structure("3PTB", str(INPUTS / "3PTB.pdb"))

    io = PDBIO()
    io.set_structure(struct)
    rec_pdb = PRECOMP / "3PTB_receptor.pdb"
    crys_pdb = PRECOMP / "crystal_BEN.pdb"
    io.save(str(rec_pdb), ReceptorSelect())
    io.save(str(crys_pdb), LigandSelect())

    rec_pdbqt = PRECOMP / "receptor.pdbqt"
    lig_pdbqt = PRECOMP / "ligand_BEN.pdbqt"

    # Prepare receptor and pH-7.4 protonated Benzamidine with Open Babel
    run_cmd(["obabel", "-ipdb", str(rec_pdb), "-O", str(rec_pdbqt), "-xr", "-h"])
    run_cmd(["obabel", "-isdf", str(INPUTS / "BEN.sdf"), "-O", str(lig_pdbqt), "-p", "7.4"])

    crys_text = crys_pdb.read_text()
    _, crys_coords = extract_heavy_coords(crys_text)
    cx, cy, cz = [float(v) for v in np.mean(crys_coords, axis=0)]

    good_poses = run_vina_case(
        rec_pdbqt,
        lig_pdbqt,
        PRECOMP / "vina_good.pdbqt",
        (cx, cy, cz),
        (16.0, 16.0, 16.0),
        exhaustiveness=8,
        seed=42,
        crystal_pdb=crys_text,
    )

    shifted_center = (cx + 15.0, cy + 12.0, cz + 10.0)
    shifted_poses = run_vina_case(
        rec_pdbqt,
        lig_pdbqt,
        PRECOMP / "vina_shifted_box.pdbqt",
        shifted_center,
        (14.0, 14.0, 14.0),
        exhaustiveness=8,
        seed=42,
        crystal_pdb=crys_text,
    )

    blind_ex1_poses = run_vina_case(
        rec_pdbqt,
        lig_pdbqt,
        PRECOMP / "vina_blind_ex1.pdbqt",
        (0.0, 15.0, 18.0),
        (55.0, 55.0, 55.0),
        exhaustiveness=1,
        seed=4,
        crystal_pdb=crys_text,
    )

    blind_ex16_poses = run_vina_case(
        rec_pdbqt,
        lig_pdbqt,
        PRECOMP / "vina_blind_ex16.pdbqt",
        (0.0, 15.0, 18.0),
        (55.0, 55.0, 55.0),
        exhaustiveness=16,
        seed=4,
        crystal_pdb=crys_text,
    )

    payload = {
        "meta": {
            "complex": "Bovine Beta-Trypsin (3PTB) + Benzamidine (BEN)",
            "good_box": {"center": [round(cx, 2), round(cy, 2), round(cz, 2)], "size": [16, 16, 16], "exhaustiveness": 8},
            "shifted_box": {"center": [round(v, 2) for v in shifted_center], "size": [14, 14, 14], "exhaustiveness": 8},
            "blind_ex1_box": {"center": [0.0, 15.0, 18.0], "size": [55, 55, 55], "exhaustiveness": 1},
            "blind_ex16_box": {"center": [0.0, 15.0, 18.0], "size": [55, 55, 55], "exhaustiveness": 16},
        },
        "receptor_pdb": rec_pdb.read_text(),
        "crystal_ligand_pdb": crys_text,
        "good_poses": good_poses,
        "shifted_poses": shifted_poses,
        "blind_ex1_poses": blind_ex1_poses,
        "blind_ex16_poses": blind_ex16_poses,
    }

    out_json = PORTAL_DATA / "case2_docking.json"
    out_json.write_text(json.dumps(payload))
    print(f"Wrote {out_json} ({out_json.stat().st_size // 1024} KB)")
    print("Good pose #1:", good_poses[0]["affinity_kcal"], "kcal/mol | RMSD:", good_poses[0]["rmsd_vs_crystal"], "A")
    print("Shifted box #1:", shifted_poses[0]["affinity_kcal"], "kcal/mol | RMSD:", shifted_poses[0]["rmsd_vs_crystal"], "A")
    print("Blind ex=1 #1:", blind_ex1_poses[0]["affinity_kcal"], "kcal/mol | RMSD:", blind_ex1_poses[0]["rmsd_vs_crystal"], "A")
    print("Blind ex=16 #1:", blind_ex16_poses[0]["affinity_kcal"], "kcal/mol | RMSD:", blind_ex16_poses[0]["rmsd_vs_crystal"], "A")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
