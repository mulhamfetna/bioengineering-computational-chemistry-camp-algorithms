#!/usr/bin/env python3
"""Prepare Case 1 (4AKE vs 1AKE Adenylate Kinase) clean PDBs and JSON data for Lab 1."""

import json
from pathlib import Path
import numpy as np
from Bio.PDB import PDBIO, PDBParser, Select, Superimposer

ROOT = Path(__file__).resolve().parents[1]
CASE1 = ROOT / "cases" / "case1_protein_modelling"
INPUTS = CASE1 / "inputs"
PRECOMP = CASE1 / "precomputed"
PORTAL_DATA = ROOT / "portal" / "data"


class CleanChainSelect(Select):
    def __init__(self, chain_id: str):
        self.chain_id = chain_id

    def accept_chain(self, chain):
        return chain.id == self.chain_id

    def accept_residue(self, residue):
        return residue.id[0] == " "


def get_ca_atoms(chain):
    return [res["CA"] for res in chain if res.id[0] == " " and "CA" in res]


def build_educational_pae(res_ids: list[int], ca_shifts: np.ndarray) -> list[list[float]]:
    """Build a 54x54 downsampled illustrative PAE matrix reflecting CORE vs NMP vs LID mobility."""
    # Downsample 214 residues into 54 4-residue blocks for lightweight JSON
    n = len(res_ids)
    step = 4
    blocks = [range(i, min(i + step, n)) for i in range(0, n, step)]

    def domain_of(resnum: int) -> str:
        if 30 <= resnum <= 67:
            return "NMP"
        if 118 <= resnum <= 160:
            return "LID"
        return "CORE"

    block_dom = [domain_of(res_ids[b.start]) for b in blocks]
    block_shift = [float(np.mean(ca_shifts[list(b)])) for b in blocks]
    m = len(blocks)
    pae = []
    for i in range(m):
        row = []
        for j in range(m):
            if block_dom[i] == block_dom[j]:
                val = 1.2 + 0.08 * abs(i - j) / m
            else:
                # Reflect real inter-domain uncertainty scale between mobile domains and CORE
                val = 4.5 + 0.65 * max(block_shift[i], block_shift[j])
                val = min(val, 24.0)
            row.append(round(val, 1))
        pae.append(row)
    return pae


def main() -> int:
    PRECOMP.mkdir(parents=True, exist_ok=True)
    PORTAL_DATA.mkdir(parents=True, exist_ok=True)

    parser = PDBParser(QUIET=True)
    s_open = parser.get_structure("4AKE", str(INPUTS / "4AKE.pdb"))
    s_closed = parser.get_structure("1AKE", str(INPUTS / "1AKE.pdb"))

    io = PDBIO()
    io.set_structure(s_open)
    io.save(str(PRECOMP / "4AKE_A.pdb"), CleanChainSelect("A"))

    # Align 1AKE_A onto 4AKE_A using rigid CORE residues
    ca_open = get_ca_atoms(s_open[0]["A"])
    ca_closed = get_ca_atoms(s_closed[0]["A"])
    res_open = [r.id[1] for r in s_open[0]["A"] if r.id[0] == " " and "CA" in r]

    sup_global = Superimposer()
    sup_global.set_atoms(ca_open, ca_closed)
    global_rmsd = float(sup_global.rms)

    core_indices = [
        idx for idx, rnum in enumerate(res_open)
        if rnum <= 29 or (68 <= rnum <= 117) or rnum >= 161
    ]
    sup_core = Superimposer()
    sup_core.set_atoms([ca_open[i] for i in core_indices], [ca_closed[i] for i in core_indices])
    core_rmsd = float(sup_core.rms)
    sup_core.apply(list(s_closed[0]["A"].get_atoms()))

    io.set_structure(s_closed)
    io.save(str(PRECOMP / "1AKE_A_aligned.pdb"), CleanChainSelect("A"))

    ca_shifts = np.array([
        float(np.linalg.norm(ca_open[i].coord - ca_closed[i].coord))
        for i in range(len(ca_open))
    ])

    # Simulated pLDDT illustration matching real domain behavior (high intra-domain confidence, dips at hinges)
    hinges = {29, 30, 67, 68, 117, 118, 160, 161}
    plddt = []
    for rnum in res_open:
        dist_hinge = min(abs(rnum - h) for h in hinges)
        score = 94.5 - 11.0 * np.exp(-(dist_hinge ** 2) / 6.0)
        if rnum <= 3 or rnum >= 212:
            score -= 10.0
        plddt.append(round(float(score), 1))

    payload = {
        "meta": {
            "protein": "E. coli Adenylate Kinase",
            "open_pdb_id": "4AKE",
            "closed_pdb_id": "1AKE",
            "chain": "A",
            "n_residues": len(res_open),
            "global_ca_rmsd": round(global_rmsd, 2),
            "core_ca_rmsd": round(core_rmsd, 2),
            "lid_median_shift": round(float(np.median(ca_shifts[117:160])), 2),
            "nmp_median_shift": round(float(np.median(ca_shifts[29:67])), 2),
            "max_shift": round(float(np.max(ca_shifts)), 2),
            "max_shift_res": int(res_open[int(np.argmax(ca_shifts))]),
            "domains": {
                "CORE": "1-29, 68-117, 161-214",
                "NMP": "30-67",
                "LID": "118-160",
            },
            "note": "3D coordinates and RMSD/shift metrics are computed from RCSB 4AKE & 1AKE. pLDDT and PAE are illustrative AlphaFold2-style diagnostic profiles aligned to the real domain boundaries.",
        },
        "res_ids": res_open,
        "ca_shifts": [round(float(x), 2) for x in ca_shifts],
        "illustrative_plddt": plddt,
        "illustrative_pae_blocks": build_educational_pae(res_open, ca_shifts),
        "pdb_open": (PRECOMP / "4AKE_A.pdb").read_text(),
        "pdb_closed_aligned": (PRECOMP / "1AKE_A_aligned.pdb").read_text(),
    }

    out_json = PORTAL_DATA / "case1_adk.json"
    out_json.write_text(json.dumps(payload))
    print(f"Wrote {out_json} ({out_json.stat().st_size // 1024} KB)")
    print(f"Metrics: global_rmsd={global_rmsd:.2f} A, core_rmsd={core_rmsd:.2f} A, max_shift={np.max(ca_shifts):.2f} A")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
