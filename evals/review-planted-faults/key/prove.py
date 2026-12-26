"""Shows that the case is what it says: `python3 evals/review-planted-faults/key/prove.py`, from any folder. No model runs.

- With all thirteen faults in place the project's own tests pass and each of the thirteen checks fails.
- Once one fault is repaired, by its patch in `repairs/` alone, its check passes, the other twelve still fail, and the
  project's tests pass.
- `grade.py` takes the right verdict on `sample/` and no other, shows the agent nothing that tells the sample's two readers
  apart, and names for each fault who found it.
- The change has 900 to 1,100 changed lines, and each file of it stands in one of the three parts `request.md` names.

It ends with 0 only where all of that holds.
"""

import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
import grade  # noqa: E402

HERE = Path(__file__).resolve().parent
CASE = HERE.parent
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


def graded():
    """`grade.py` over `sample/`, with a verdict made here in place of the agent's."""
    findings, readers = grade.load(grade.SAMPLE)
    number = {finding["from"]: place for place, finding in enumerate(findings, 1)}
    right = {letter: [number[f"FOUND 1 F{place}"]] for place, letter in enumerate(grade.CLASSES, 1)}
    expect(grade.slips(findings, right) == [], "the right verdict on the sample is taken")
    for told, change in {
        "misses a fault": lambda own, other: [],
        "takes the other finding at its place": lambda own, other: [other],
        "takes both": lambda own, other: [own, other],
    }.items():
        refused = [
            grade.slips(findings, right | {letter: change(right[letter][0], number[f"MISSED 1 F{place}"])}) == [letter]
            for place, letter in enumerate(grade.CLASSES, 1)
        ]
        expect(all(refused), f"a verdict that {told} is refused, at each of the thirteen")
    expect(not re.search(r"FOUND|MISSED|L-\d", grade.shown(findings)), "the agent is not shown who wrote a finding")
    table = grade.table(findings, readers, right)
    rows = re.findall(r"^\| ([A-M]) \| yes \| FOUND \(review-code, slice\): L-(\d+) \|$", table, re.M)
    named = [(letter, str(place)) for place, letter in enumerate(grade.CLASSES, 1)]
    expect(rows == named, "the table names for each of the thirteen faults the one reader and finding that found it")


graded()

with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
    lay(folder)
    code, passed = look(folder, "")
    expect(code == 0, "the project's tests pass with all thirteen faults in place")
    expect(passed == "", f"each of the thirteen checks fails there; passed: {passed or 'none'}")

    lines = run(folder, "git", "diff", "--numstat", RANGE).stdout.splitlines()
    count = sum(int(number) for line in lines for number in line.split("\t")[:2])
    expect(900 <= count <= 1100, f"the change has {count} changed lines")
    changed = sorted(line.split("\t")[2] for line in lines)
    parts = re.findall(r"^\d\. \*\*.*?\*\*(.*?)$", (CASE / "request.md").read_text(encoding="utf-8"), re.M)
    named = sorted(name for part in parts for name in re.findall(r"`([^`]+)`", part))
    expect(len(parts) == 3 and named == changed, "each changed file stands in one of the three parts of the request")

    for letter in grade.CLASSES:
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
