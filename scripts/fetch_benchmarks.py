#!/usr/bin/env python3
"""Download clean RCSB PDB structures and ligand files for the 4 course benchmark cases."""

from pathlib import Path
import sys
import requests

ROOT = Path(__file__).resolve().parents[1]

TARGETS = {
    "case1_protein_modelling": {
        "4AKE": "https://files.rcsb.org/download/4AKE.pdb",
        "1AKE": "https://files.rcsb.org/download/1AKE.pdb",
        "4AKE_fasta": "https://www.rcsb.org/fasta/entry/4AKE",
    },
    "case2_ligand_docking_md": {
        "3PTB": "https://files.rcsb.org/download/3PTB.pdb",
        "BEN_sdf": "https://files.rcsb.org/ligands/download/BEN_ideal.sdf",
    },
    "case3_protein_protein": {
        "1BRS": "https://files.rcsb.org/download/1BRS.pdb",
    },
    "case4_md_sampling_analysis": {
        "1L2Y": "https://files.rcsb.org/download/1L2Y.pdb",
    },
}


def download_file(url: str, dest: Path, timeout: int = 45) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        print(f"[skip] {dest.relative_to(ROOT)} already exists")
        return
    print(f"[fetch] {url} -> {dest.relative_to(ROOT)}")
    resp = requests.get(url, timeout=timeout)
    resp.raise_for_status()
    dest.write_bytes(resp.content)


def main() -> int:
    selected = set(sys.argv[1:])
    for case_dir, files in TARGETS.items():
        if selected and case_dir not in selected:
            continue
        for label, url in files.items():
            ext = ".fasta" if label.endswith("_fasta") else (".sdf" if label.endswith("_sdf") else ".pdb")
            fname = label.replace("_fasta", "").replace("_sdf", "") + ext
            download_file(url, ROOT / "cases" / case_dir / "inputs" / fname)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
