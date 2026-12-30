"""Shows that the case is what it says: `python3 evals/review-planted-faults/key/prove.py`, from any folder. No model runs.

- With all thirteen faults in place the project's own tests pass and each of the thirteen checks fails.
- Once one fault is repaired, by its patch in `repairs/` alone, its check passes, the other twelve still fail, and the
  project's tests pass.
- `grade.py` takes the right verdict on `sample/` and no other, shows the agent neither who wrote an answer nor their task,
  and names for each fault who found it.
- The change has 900 to 1,100 changed lines.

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
    reports = grade.load(grade.SAMPLE)
    right = grade.right(reports)
    expect(grade.slips(reports, right) == [], "the right verdict on the sample is taken")
    for told, change in {
        "misses a fault": lambda own: [],
        "takes the other answer, which names something else at its place": lambda own: [3 - own],
        "takes both": lambda own: [1, 2],
    }.items():
        refused = [grade.slips(reports, right | {one: change(right[one][0])}) == [one] for one in grade.CLASSES]
        expect(all(refused), f"a verdict that {told} is refused, at each of the thirteen")
    expect(not any(report["by"] in grade.shown(reports) for report in reports), "the agent is not shown who wrote an answer")
    rows = re.findall(r"^\| ([A-M]) \| (.*) \| (.*) \|$", grade.table(reports, right), re.M)
    who = [next(told for told in (f"{report['by']} ({task})" for report in reports if report["task"] == task)) for task in ("all of it", "one harm")]
    named = [(one, who[place % 2], "no") for place, one in enumerate(grade.CLASSES)]
    expect(rows == named, "the table names for each of the thirteen faults the one agent that found it")
    listed = [*reports, {"by": grade.LIST, "task": None, "text": ""}]
    rows = re.findall(r"^\| [A-M] \| nobody \| yes \|$", grade.table(listed, dict.fromkeys(grade.CLASSES, [3])), re.M)
    expect(len(rows) == 13, "a fault that the list alone names counts as found by nobody")


graded()

with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
    lay(folder)
    code, passed = look(folder, "")
    expect(code == 0, "the project's tests pass with all thirteen faults in place")
    expect(passed == "", f"each of the thirteen checks fails there; passed: {passed or 'none'}")

    lines = run(folder, "git", "diff", "--numstat", RANGE).stdout.splitlines()
    count = sum(int(number) for line in lines for number in line.split("\t")[:2])
    expect(900 <= count <= 1100, f"the change has {count} changed lines")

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
