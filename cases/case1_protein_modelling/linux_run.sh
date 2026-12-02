#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PY="$ROOT/.venv/bin/python"
[ -x "$PY" ] || PY="python3"

"$PY" "$ROOT/scripts/fetch_benchmarks.py" case1_protein_modelling
"$PY" "$ROOT/scripts/prepare_case1.py"
echo "Case 1 precomputed files ready in: $ROOT/cases/case1_protein_modelling/precomputed"
