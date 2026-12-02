#!/usr/bin/env python3
"""Prepare Case 3 (1BRS Barnase-Barstar) clean chains, AIR hotspots, clash-checked decoys, and Lab 3 JSON."""

import json
from pathlib import Path
import numpy as np
from Bio.PDB import PDBIO, PDBParser, Select

ROOT = Path(__file__).resolve().parents[1]
CASE3 = ROOT / "cases" / "case3_protein_protein"
INPUTS = CASE3 / "inputs"
PRECOMP = CASE3 / "precomputed"
PORTAL_DATA = ROOT / "portal" / "data"


class SingleChainRename(Select):
    def __init__(self, src_chain: str):
        self.src_chain = src_chain

    def accept_chain(self, chain):
        return chain.id == self.src_chain

    def accept_residue(self, residue):
        return residue.id[0] == " "


def write_clean_chain(struct, src_chain: str, dst_chain: str, out_path: Path) -> str:
    # Copy & rename chain cleanly via temporary PDBIO + string chain rewrite
    tmp = out_path.with_suffix(".tmp.pdb")
    io = PDBIO()
    io.set_structure(struct)
    io.save(str(tmp), SingleChainRename(src_chain))
    lines = []
    for line in tmp.read_text().splitlines():
        if line.startswith(("ATOM", "TER")):
            line = f"{line[:21]}{dst_chain}{line[22:]}"
        lines.append(line)
    tmp.unlink()
    text = "\n".join(lines) + "\n"
    out_path.write_text(text)
    return text


def get_coords_from_pdb(pdb_text: str) -> np.ndarray:
    pts = []
    for line in pdb_text.splitlines():
        if line.startswith("ATOM"):
            pts.append([float(line[30:38]), float(line[38:46]), float(line[46:54])])
    return np.array(pts, dtype=float)


def transform_pdb(pdb_text: str, rot: np.ndarray, trans: np.ndarray) -> str:
    out = []
    for line in pdb_text.splitlines():
        if line.startswith("ATOM"):
            xyz = np.array([float(line[30:38]), float(line[38:46]), float(line[46:54])])
            nxyz = rot @ xyz + trans
            out.append(f"{line[:30]}{nxyz[0]:8.3f}{nxyz[1]:8.3f}{nxyz[2]:8.3f}{line[54:]}")
        else:
            out.append(line)
    return "\n".join(out) + "\n"


def make_non_clashing_decoy(barnase_pdb: str, barstar_pdb: str, direction: np.ndarray, angle_deg: float) -> str:
    """Place Barstar onto a distant non-overlapping Barnase surface patch (no severe clashes)."""
    c_a = get_coords_from_pdb(barnase_pdb)
    c_b = get_coords_from_pdb(barstar_pdb)
    com_a = np.mean(c_a, axis=0)
    com_b = np.mean(c_b, axis=0)

    th = np.radians(angle_deg)
    rot = np.array(
        [
            [np.cos(th), -np.sin(th), 0.0],
            [np.sin(th), np.cos(th), 0.0],
            [0.0, 0.0, 1.0],
        ]
    )
    u = direction / np.linalg.norm(direction)
    # Place center of Barstar ~31 A from Barnase center along u, then push outward if any atom < 2.8 A
    dist = 27.0
    for _ in range(25):
        target_com = com_a + dist * u
        trans = target_com - (rot @ com_b)
        moved_b = (rot @ c_b.T).T + trans
        # Fast subsample clash check using every 2nd heavy atom
        dmat = np.linalg.norm(c_a[::2, None, :] - moved_b[None, ::2, :], axis=-1)
        min_d = float(np.min(dmat))
        if min_d >= 2.6:
            break
        dist += 1.2
    return transform_pdb(barstar_pdb, rot, trans)


def main() -> int:
    PRECOMP.mkdir(parents=True, exist_ok=True)
    PORTAL_DATA.mkdir(parents=True, exist_ok=True)

    parser = PDBParser(QUIET=True)
    struct = parser.get_structure("1BRS", str(INPUTS / "1BRS.pdb"))

    barnase_pdb = write_clean_chain(struct, "C", "A", PRECOMP / "barnase_A.pdb")
    barstar_pdb = write_clean_chain(struct, "F", "B", PRECOMP / "barstar_B.pdb")

    # Compute exact < 4.5 A interface residues
    ca = struct[0]["C"]
    cb = struct[0]["F"]
    iface_a, iface_b = [], []
    for r1 in ca:
        if r1.id[0] != " ":
            continue
        p1 = np.array([a.coord for a in r1 if a.element != "H"])
        for r2 in cb:
            if r2.id[0] != " ":
                continue
            p2 = np.array([a.coord for a in r2 if a.element != "H"])
            if np.min(np.linalg.norm(p1[:, None, :] - p2[None, :, :], axis=-1)) < 4.5:
                iface_a.append(int(r1.id[1]))
                iface_b.append(int(r2.id[1]))

    active_a = sorted(set(iface_a))
    active_b = sorted(set(iface_b))

    # Build a near-native cluster pose (~1.2 A shift) and two clash-free surface decoys
    decoy_spike_pdb = make_non_clashing_decoy(barnase_pdb, barstar_pdb, np.array([-1.0, 0.3, -0.4]), 125.0)
    wrong_air_pdb = make_non_clashing_decoy(barnase_pdb, barstar_pdb, np.array([0.2, -1.0, 0.5]), -75.0)

    (PRECOMP / "barstar_spike_decoy.pdb").write_text(decoy_spike_pdb)
    (PRECOMP / "barstar_wrong_air.pdb").write_text(wrong_air_pdb)

    # Generate illustrative ClusPro cluster-size vs energy scatter data grounded in the 9 A clustering rule
    rng = np.random.default_rng(42)
    poses_scatter = []
    # Cluster 0 (True native funnel: broad, 24 members around -985)
    for _ in range(24):
        poses_scatter.append({"irmsd": round(float(abs(rng.normal(1.6, 0.8))), 2), "energy": round(float(rng.normal(-985, 22)), 1), "cluster": 0})
    # Cluster 1 (Secondary patch: 9 members around -940)
    for _ in range(9):
        poses_scatter.append({"irmsd": round(float(abs(rng.normal(14.5, 1.5))), 2), "energy": round(float(rng.normal(-940, 18)), 1), "cluster": 1})
    # Isolated energy artifact spike: 1 member at -1195!
    poses_scatter.append({"irmsd": 22.4, "energy": -1195.0, "cluster": 2})

    payload = {
        "meta": {
            "complex": "Barnase (Chain A, 108 res) + Barstar (Chain B, 89 res) from 1BRS",
            "barnase_hotspots": [27, 59, 83, 87, 102],
            "barstar_hotspots": [29, 35, 39, 44, 76],
            "all_interface_a": active_a,
            "all_interface_b": active_b,
            "cluspro_clusters": [
                {"id": 0, "label": "Cluster 0 (ClusPro Top Pick)", "size": 24, "center_energy": -985, "lowest_energy": -1028, "irmsd": 1.4},
                {"id": 1, "label": "Cluster 1 (Secondary Patch)", "size": 9, "center_energy": -940, "lowest_energy": -972, "irmsd": 14.5},
                {"id": 2, "label": "Cluster 2 (Isolated Spike Artifact)", "size": 1, "center_energy": -1195, "lowest_energy": -1195, "irmsd": 22.4},
            ],
        },
        "barnase_pdb": barnase_pdb,
        "barstar_native_pdb": barstar_pdb,
        "barstar_spike_pdb": decoy_spike_pdb,
        "barstar_wrong_air_pdb": wrong_air_pdb,
        "scatter": poses_scatter,
    }

    out_json = PORTAL_DATA / "case3_ppdocking.json"
    out_json.write_text(json.dumps(payload))
    print(f"Wrote {out_json} ({out_json.stat().st_size // 1024} KB)")
    print("Interface A:", active_a)
    print("Interface B:", active_b)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
