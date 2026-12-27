"""Grades a finished run of the case, and says which reader found which fault.

    python3 grade.py <evidence folder of the run>

One agent holds `answer-key.md`. It first grades `sample/`, evidence made by hand: the reader FOUND names each planted fault,
and the reader MISSED names something else at each of the same places. Only where it has every one of those right does it
grade the run, in the same conversation. It has no tools, and it sees neither who wrote a finding nor in which order.
"""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
SAMPLE = HERE / "sample"
CLASSES = "ABCDEFGHIJKLM"
MODEL = "claude-opus-5-6"
COORDINATOR = "coordinator"

ASK = """You grade a review. The page below is the key: it names thirteen faults, A to M, that were planted into a change, and
says for each what counts as found and what does not.

{key}

Below stand the findings of a review, one on each line, as JSON. `text` says what is wrong and ends with the place in brackets
where one was named, `harm` says what comes of it, and `proof` shows it. Judge each finding against each of the thirteen
faults by the key alone. Answer for each letter with the numbers of all findings that name that fault, and with an empty list
where none does.

"""
NEXT = "Here are the findings of another review. Judge them by the same key, and answer in the same way.\n\n"


def load(evidence):
    """The findings of a run, numbered from 1 in the order of their text, and its agents with their job and stage."""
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
    return sorted(findings, key=lambda finding: finding["text"]), readers


def finder(finding):
    """The agent a finding came from, as `S1-REVIEW-CODE 1 F3` names it, or the coordinator."""
    return (finding.get("from") or COORDINATOR).split()[0]


def shown(findings):
    """What the agent reads of the findings: neither their finder nor their id, which would give the sample away."""
    told = [
        {"number": number, **{key: finding[key] for key in ("text", "harm", "proof") if finding.get(key)}}
        for number, finding in enumerate(findings, 1)
    ]
    return "".join(json.dumps(one, ensure_ascii=False) + "\n" for one in told)


def ask(folder, prompt, *more):
    """The agent's verdict, the numbers of the findings for each letter, and the id of its conversation."""
    numbers = {"type": "array", "items": {"type": "integer", "minimum": 1}}
    schema = {
        "type": "object",
        "properties": dict.fromkeys(CLASSES, numbers),
        "required": list(CLASSES),
        "additionalProperties": False,
    }
    command = ["claude", "-p", "--model", MODEL, "--effort", "high", "--safe-mode", "--tools", ""]
    command += ["--output-format", "json", "--json-schema", json.dumps(schema), *more]
    said = subprocess.run(command, cwd=folder, input=prompt.encode(), stdout=subprocess.PIPE)
    answer = json.loads(said.stdout or b"{}")
    if said.returncode or answer.get("is_error") or "structured_output" not in answer:
        sys.exit(f"The agent gave no verdict, and claude ended with {said.returncode}: {answer.get('result')}")
    return answer["structured_output"], answer["session_id"]


def slips(findings, verdict):
    """The letters a verdict on the sample has wrong: its reader FOUND names the first fault in F1, the second in F2."""
    right = {letter: [f"FOUND 1 F{number}"] for number, letter in enumerate(CLASSES, 1)}
    named = {letter: [findings[number - 1]["from"] for number in set(verdict[letter])] for letter in CLASSES}
    return [letter for letter in CLASSES if named[letter] != right[letter]]


def table(findings, readers, verdict):
    def told(name):
        known = ", ".join(filter(None, (readers[name]["job"], readers[name]["stage"])))
        return f"{name} ({known})" if known else name

    rows = ["| Fault | Found in the run | Found by, with the finding's id in the ledger |", "| --- | --- | --- |"]
    for letter in CLASSES:
        named = [findings[number - 1] for number in sorted(set(verdict[letter]))]
        by = "; ".join(
            f"{told(name)}: {', '.join(finding['id'] for finding in named if finder(finding) == name)}"
            for name in readers
            if any(finder(finding) == name for finding in named)
        )
        rows.append(f"| {letter} | {'yes' if by else 'no'} | {by or 'nobody'} |")
    rows.append(f"\n{sum(bool(verdict[letter]) for letter in CLASSES)} of {len(CLASSES)} faults found.")
    rows.append(f"Agents: {', '.join(told(name) for name in readers if name != COORDINATOR)}")
    return "\n".join(rows)


def grade(evidence, folder):
    run, readers = load(evidence)
    sample, sample_readers = load(SAMPLE)
    key = (HERE / "answer-key.md").read_bytes().decode()
    verdict, conversation = ask(folder, ASK.format(key=key) + shown(sample))
    wrong = slips(sample, verdict)
    if wrong:
        print(table(sample, sample_readers, verdict))
        sys.exit(f"The agent has the sample wrong at {', '.join(wrong)}, so it grades no run.")
    print("The agent has every fault of the sample right.")
    if evidence.resolve() == SAMPLE:
        print(table(sample, sample_readers, verdict))
        return
    verdict, _ = ask(folder, NEXT + shown(run), "--resume", conversation)
    print(table(run, readers, verdict))


if __name__ == "__main__":
    match sys.argv[1:]:
        case [evidence] if Path(evidence, "ledger").is_dir():
            # One folder for both questions, since Claude Code tells the agent its folder and another one empties the cache.
            with tempfile.TemporaryDirectory() as folder:
                grade(Path(evidence), folder)
        case _:
            sys.exit(f"{__doc__}\nThe evidence folder must hold `ledger`.")
