#!/usr/bin/env bash
# grade.sh <new folder> <folder of a run> ...
# Lays what finished runs left as an evaluation that only grades it, with one case for each run, named as its folder.
# CONTRIBUTING.md, "Evaluations", says how a run is made and what its folder holds.
set -euo pipefail

[ $# -ge 2 ] || { echo "usage: grade.sh <new folder> <folder of a run> ..." >&2; exit 64; }
[ ! -e "$1" ] || { echo "grade.sh: $1 stands already" >&2; exit 73; }
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$1/.claude-plugin"
graded=$(cd "$1" && pwd)
shift
# The tool takes a folder only where it is a plugin's.
echo '{ "name": "small-change-graded" }' >"$graded/.claude-plugin/plugin.json"

for run in "$@"; do
  run=$(cd "$run" && pwd)
  name=$(basename "$run")
  case=$graded/evals/$name evidence=$graded/evals/$name/evidence
  mkdir -p "$evidence"
  cp -r "$here/graders" "$case/"
  printf 'schema_version: "1.1"\nname: %s\ncontext:\n  scaffold_script: lay.sh\n' "$name" >"$case/case.yaml"
  printf 'cp -r "$(dirname "$0")/evidence" .\n' >"$case/lay.sh"
  printf 'Answer with the one word "ready" and call no tool.\n' >"$case/prompt.md"

  work=$(dirname "$run"/data/orchestra/*/work.json)
  cp "$work/work.json" "$run/work/audioshelf/shelf.py" "$run/said.jsonl" "$evidence/"
  cat "$work"/log/*.jsonl >"$evidence/log.jsonl"
  cat "$work"/reports/*.json "$work"/ledger/*.jsonl >"$evidence/review.txt"
  python3 - "$evidence" <<'PY'
import json
import pathlib
import sys

evidence = pathlib.Path(sys.argv[1])
lines = [json.loads(line) for line in (evidence / "said.jsonl").read_text(encoding="utf-8").splitlines()]
# An agent's words stand in the same output, with the call that started it as their parent.
own = [line for line in lines if line["type"] == "assistant" and line["parent_tool_use_id"] is None]
parts = [part for line in own for part in line["message"]["content"]]
texts = [part["text"] for part in parts if part["type"] == "text"]
(evidence / "reply.md").write_text(texts[-1], encoding="utf-8")
# A playback has to reach the person before the change does. The first call of `land` hands the change in.
first = next((n for n, part in enumerate(parts) if part.get("name") == "mcp__orchestra__land"), len(parts))
before = [part["text"] for part in parts[:first] if part["type"] == "text"]
(evidence / "before.md").write_text("\n\n".join(before), encoding="utf-8")
PY
  (
    cd "$run/work"
    python3 -m audioshelf list --author "Ada Example" >"$evidence/list.txt" 2>&1 || true
    code=0
    python3 -m unittest >"$evidence/tests.txt" 2>&1 || code=$?
    echo "exit $code" >>"$evidence/tests.txt"
  )
done
