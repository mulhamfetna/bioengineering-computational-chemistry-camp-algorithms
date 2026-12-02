#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PY="$ROOT/.venv/bin/python"
[ -x "$PY" ] || PY="python3"

"$PY" "$ROOT/scripts/fetch_benchmarks.py" case4_md_sampling_analysis
"$PY" "$ROOT/scripts/run_case4_md.py"
echo "Case 4 GROMACS outputs ready in: $ROOT/cases/case4_md_sampling_analysis/precomputed"