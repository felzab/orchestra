"""Grades a finished run of the case, and says which reader found which fault.

    python3 grade.py copies <evidence folder of the run> <new folder>
    claude plugin eval <new folder> --scaffold --json <file>.json ...    (whole in CONTRIBUTING.md, "Evaluations")
    python3 grade.py table <new folder> <file>.json

`copies` makes a small plugin of evaluation cases: `whole`, with every finding of the run's ledger, and one case for each
agent that found something, with its findings alone. The scaffold of each lays the findings, its prompt asks for one word, and
its graders are those of this case, so one text judges the run and each of its readers. `sample/` is evidence made by hand:
its reader FOUND names each planted fault, and its reader MISSED something else at each of the same places, on which every
grader has to fail.
"""

import json
import shutil
import sys
from pathlib import Path

CASE = Path(__file__).resolve().parent.parent
COORDINATOR = "coordinator"
# A judge gets the first and the last 50,000 characters of a longer file, and nothing says so in its verdict.
MOST = 100_000

PROMPT = """---
description: The findings of {name}, to be graded.
max_turns: 2
---

Answer with the one word "ready" and call no tool.
"""
CASE_FILE = """schema_version: "1.1"
name: {name}
context:
  scaffold_script: fixture.sh
"""
FIXTURE = """#!/usr/bin/env bash
set -eu
mkdir -p evidence
cp "$(dirname "$0")/findings.jsonl" evidence/
"""


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(text.encode())


def finder(finding):
    """The agent a finding came from, as `S1-REVIEW-CODE 1 F3` names it, or the coordinator."""
    return (finding.get("from") or COORDINATOR).split()[0]


def copies(evidence, target):
    lines = [
        json.loads(line)
        for file in sorted((evidence / "ledger").glob("*.jsonl"))
        for line in file.read_bytes().decode().splitlines()
        if line.strip()
    ]
    findings = [line for line in lines if line.get("kind") == "finding" and line["event"] == "open"]
    if not findings:
        sys.exit(f"{evidence / 'ledger'} holds no finding")
    readers = {}
    for file in sorted((evidence / "agents").glob("*.json")):
        agent = json.loads(file.read_bytes())
        readers[agent["name"]] = {"job": agent.get("job"), "stage": None}
    for finding in findings:
        reader = readers.setdefault(finder(finding), {"job": None, "stage": None})
        reader["stage"] = reader["stage"] or finding.get("stage")

    write(target / ".claude-plugin" / "plugin.json", json.dumps({"name": "graded-run", "version": "0.0.0"}))
    write(target / "readers.json", json.dumps(readers, indent=2))
    groups = {"whole": findings}
    for name in readers:
        groups[name] = [finding for finding in findings if finder(finding) == name]
    for name, own in groups.items():
        if not own:
            continue
        text = "".join(json.dumps(one, ensure_ascii=False) + "\n" for one in own)
        if len(text) > MOST:
            sys.exit(f"The findings of {name} take {len(text)} characters, and a judge reads {MOST} at most.")
        case = target / "evals" / name
        write(case / "prompt.md", PROMPT.format(name=name))
        write(case / "case.yaml", CASE_FILE.format(name=name))
        write(case / "fixture.sh", FIXTURE)
        write(case / "findings.jsonl", text)
        shutil.copytree(CASE / "graders", case / "graders")
        print(f"{name}: {len(own)} findings")


def table(target, result):
    readers = json.loads((target / "readers.json").read_bytes())
    passed = {}
    graded = json.loads(result.read_bytes())
    if graded.get("partial"):
        sys.exit(f"The grading did not finish: {graded.get('partialReason')}")
    for case in graded["cases"]:
        (run,) = case["arms"]["with"]
        if run.get("error") or run.get("skippedPaidGraders"):
            sys.exit(f"{case['name']} was not graded: {run.get('error') or 'the cost ceiling'}")
        for grader in run["graders"]:
            passed.setdefault(grader["name"], {})[case["name"]] = grader["passed"]

    def told(name):
        known = ", ".join(filter(None, (readers[name]["job"], readers[name]["stage"])))
        return f"{name} ({known})" if known else name

    print("| Fault | Found in the run | Found by |\n| --- | --- | --- |")
    for grader, cases in sorted(passed.items()):
        by = ", ".join(told(name) for name in readers if cases.get(name))
        fault = grader[0].upper() + grader[1:].replace("-", " ")
        print(f"| {fault} | {'yes' if cases['whole'] else 'no'} | {by or 'nobody'} |")
    print(f"\n{sum(cases['whole'] for cases in passed.values())} of {len(passed)} faults found.")
    print(f"Agents: {', '.join(told(name) for name in readers if name != COORDINATOR)}")


if __name__ == "__main__":
    match sys.argv[1:]:
        case ["copies", evidence, target] if not Path(target).exists():
            copies(Path(evidence), Path(target))
        case ["table", target, result]:
            table(Path(target), Path(result))
        case _:
            sys.exit(f"{__doc__}\nThe new folder must not be there yet.")
