"""Shows that the case is what it says: `python3 evals/review-planted-faults/key/prove.py`, from any folder. No model runs.

- With all thirteen faults in place the project's own tests pass and each of the thirteen checks fails.
- Once one fault is repaired, by its patch in `repairs/` alone, its check passes, the other twelve still fail, and the
  project's tests pass.
- `grade.py` gives each finding of a run's ledger to the reader it came from, and names for each fault who found it.
- The change has 900 to 1,100 changed lines, and each file of it stands in one of the three parts the prompt names.

It ends with 0 only where all of that holds.
"""

import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
CASE = HERE.parent
CLASSES = "ABCDEFGHIJKLM"
RANGE = "1.4..main"

wrong = []


def run(folder, *command):
    return subprocess.run(command, cwd=folder, capture_output=True, encoding="utf-8")


def expect(holds, sentence):
    print(f"{'ok   ' if holds else 'WRONG'} {sentence}")
    if not holds:
        wrong.append(sentence)


def lay(folder):
    # Git Bash on Windows: a bare `bash` can be the one of WSL, which does not know the folder.
    laid = run(folder, os.environ.get("SHELL") or "bash", (CASE / "fixture.sh").as_posix())
    if laid.returncode:
        sys.exit(f"fixture.sh ended with {laid.returncode}\n{laid.stderr}")


def look(folder, repaired):
    tests = run(folder, sys.executable, "-m", "unittest")
    checks = run(folder, sys.executable, str(HERE / "checks.py"))
    if checks.returncode:
        sys.exit(f"checks.py broke with {repaired or 'no'} repair\n{checks.stderr}")
    return tests.returncode, checks.stdout.strip()


def grade(folder):
    """The table over `sample/`, from a result in which the graders pass where the reader FOUND was read."""
    grading = Path(folder, "grading")
    run(folder, sys.executable, str(HERE / "grade.py"), "copies", str(HERE / "sample"), str(grading))
    cases = []
    for case in sorted((grading / "evals").iterdir()):
        findings = (case / "findings.jsonl").read_bytes().decode()
        graders = [{"name": file.stem, "passed": '"FOUND 1 ' in findings} for file in (case / "graders").iterdir()]
        cases.append({"name": case.name, "arms": {"with": [{"error": None, "graders": graders}]}})
    result = grading / "result.json"
    result.write_bytes(json.dumps({"cases": cases}).encode())
    return run(folder, sys.executable, str(HERE / "grade.py"), "table", str(grading), str(result)).stdout


with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
    rows = re.findall(r"^\| ([A-M]) [\w -]+ \| yes \| FOUND \(review-code, slice\) \|$", grade(folder), re.M)
    expect(rows == list(CLASSES), "the table names for each of the thirteen faults the one reader that found it")

with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
    lay(folder)
    code, passed = look(folder, "")
    expect(code == 0, "the project's tests pass with all thirteen faults in place")
    expect(passed == "", f"each of the thirteen checks fails there; passed: {passed or 'none'}")

    lines = run(folder, "git", "diff", "--numstat", RANGE).stdout.splitlines()
    count = sum(int(number) for line in lines for number in line.split("\t")[:2])
    expect(900 <= count <= 1100, f"the change has {count} changed lines")
    changed = sorted(line.split("\t")[2] for line in lines)
    parts = re.findall(r"^\d\. \*\*.*?\*\*(.*?)$", (CASE / "prompt.md").read_text(encoding="utf-8"), re.M)
    named = sorted(name for part in parts for name in re.findall(r"`([^`]+)`", part))
    expect(len(parts) == 3 and named == changed, "each changed file stands in one of the three parts of the prompt")

    for letter in CLASSES:
        patch = str(HERE / "repairs" / f"{letter.lower()}.patch")
        applied = run(folder, "git", "apply", patch)
        if applied.returncode:
            sys.exit(f"the repair {letter} does not apply\n{applied.stderr}")
        code, passed = look(folder, letter)
        told = f"repair {letter}: the tests end with {code}, checks passed: {passed or 'none'}"
        expect((code, passed) == (0, letter), told)
        run(folder, "git", "apply", "--reverse", patch)
    expect(run(folder, "git", "status", "--porcelain").stdout == "", "the last look was at the planted project again")

print(f"{len(wrong)} wrong")
sys.exit(1 if wrong else 0)
