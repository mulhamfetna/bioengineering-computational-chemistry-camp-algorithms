#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PY="$ROOT/.venv/bin/python"
[ -x "$PY" ] || PY="python3"

"$PY" "$ROOT/scripts/fetch_benchmarks.py" case2_ligand_docking_md
if [ ! -f "$ROOT/cases/case2_ligand_docking_md/precomputed/vina_good.pdbqt" ]; then
  "$PY" "$ROOT/scripts/prepare_case2_docking.py"
fi
"$PY" "$ROOT/scripts/run_case2_md.py"
echo "Case 2 Part B (End-to-End GROMACS MD) outputs ready in: $ROOT/cases/case2_ligand_docking_md/precomputed/md"