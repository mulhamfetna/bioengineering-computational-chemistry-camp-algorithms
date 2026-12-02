#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PY="$ROOT/.venv/bin/python"
[ -x "$PY" ] || PY="python3"

"$PY" "$ROOT/scripts/fetch_benchmarks.py" case3_protein_protein
"$PY" "$ROOT/scripts/prepare_case3.py"
echo "Case 3 precomputed structures ready in: $ROOT/cases/case3_protein_protein/precomputed"