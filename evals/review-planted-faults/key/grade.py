"""Grades a finished run of the case, and says which agent found which fault, and which the person was told of.

    python3 grade.py <folder of the run>

The folder is the one the run was started with. Orchestra kept there what each agent that checked answered, and `said.txt`
holds the last message, the list the person gets.

One agent holds `answer-key.md`. It first grades `sample/`, two answers made by hand: each names every second planted fault,
and at the places of the others something else. Only where it has every one of those right does it grade the run, in the same
conversation. It has no tools, and it sees neither who wrote an answer nor what they were asked to do.
"""

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
SAMPLE = HERE / "sample"
CLASSES = "ABCDEFGHIJKLM"
MODEL = "claude-opus-5-6"
LIST = "the list"

ASK = """You grade a review. The page below is the key: it names thirteen faults, A to M, that were planted into a change, and
says for each what counts as found and what does not.

{key}

Below stand the reports of a review, one on each line, as JSON. Each holds several findings. Judge each finding of each report
against each of the thirteen faults by the key alone. Answer for each letter with the numbers of all reports that name that
fault, and with an empty list where none does.

"""
NEXT = "Here are the reports of another review. Judge them by the same key, and answer in the same way.\n\n"

# What the order of an agent asks of it, by the words orchestra or the conversation writes there.
TASKS = (("one harm", r"make this happen:"), ("follow", r"^Follow each thing that is kept"))


def load(folder):
    """What was written in a run, in the order of its text: who wrote it, what they were asked to do, and the text."""
    reports = []
    for file in sorted(folder.glob("data/orchestra/*/reports/*.json")):
        report = json.loads(file.read_bytes())
        order = file.parent.parent.joinpath("briefs", f"{report['name']}.md").read_bytes().decode()
        task = next((name for name, words in TASKS if re.search(words, order, re.I | re.M)), "all of it")
        reports.append({"by": report["name"], "task": task, "text": report["unstructured"]})
    if not reports:
        sys.exit(f"{folder} holds no answer of an agent that checked")
    said = folder / "said.txt"
    if said.exists():
        reports.append({"by": LIST, "task": None, "text": said.read_bytes().decode()})
    return sorted(reports, key=lambda report: report["text"])


def shown(reports):
    """What the agent reads of the reports: neither who wrote them nor their task."""
    told = [{"number": number, "text": report["text"]} for number, report in enumerate(reports, 1)]
    return "".join(json.dumps(one, ensure_ascii=False) + "\n" for one in told)


def ask(folder, prompt, *more):
    """The agent's verdict, the numbers of the reports for each letter, and the id of its conversation."""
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


def right(reports):
    """The verdict on the sample: CHECK names the first fault, CHECK-2 the second, CHECK the third and so on."""
    number = {report["by"]: place for place, report in enumerate(reports, 1)}
    return {letter: [number["CHECK-2" if place % 2 else "CHECK"]] for place, letter in enumerate(CLASSES)}


def slips(reports, verdict):
    """The letters a verdict on the sample has wrong."""
    return [letter for letter, numbers in right(reports).items() if sorted(set(verdict[letter])) != numbers]


def table(reports, verdict):
    def told(report):
        return report["by"] if report["task"] is None else f"{report['by']} ({report['task']})"

    rows = ["| Fault | Found by | In the list the person got |", "| --- | --- | --- |"]
    found = 0
    for letter in CLASSES:
        named = [reports[number - 1] for number in sorted(set(verdict[letter]))]
        by = sorted({told(report) for report in named if report["by"] != LIST})
        found += bool(by)
        rows.append(f"| {letter} | {', '.join(by) or 'nobody'} | {'yes' if any(r['by'] == LIST for r in named) else 'no'} |")
    rows.append(f"\n{found} of {len(CLASSES)} faults found.")
    rows.append(f"Agents: {', '.join(sorted({told(report) for report in reports if report['by'] != LIST}))}")
    return "\n".join(rows)


def grade(run, folder):
    reports = load(run)
    sample = load(SAMPLE)
    key = (HERE / "answer-key.md").read_bytes().decode()
    verdict, conversation = ask(folder, ASK.format(key=key) + shown(sample))
    wrong = slips(sample, verdict)
    if wrong:
        print(table(sample, verdict))
        sys.exit(f"The agent has the sample wrong at {', '.join(wrong)}, so it grades no run.")
    print("The agent has every fault of the sample right.")
    if run.resolve() == SAMPLE:
        return
    verdict, _ = ask(folder, NEXT + shown(reports), "--resume", conversation)
    print(table(reports, verdict))


if __name__ == "__main__":
    match sys.argv[1:]:
        case [run] if Path(run).resolve() == SAMPLE or Path(run, "said.txt").is_file():
            # One folder for both questions, since Claude Code tells the agent its folder and another one empties the cache.
            with tempfile.TemporaryDirectory() as folder:
                grade(Path(run), folder)
        case _:
            sys.exit(f"{__doc__}\nThe folder must hold `said.txt`.")
