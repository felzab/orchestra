---
description: >-
  A first form of the case: one runner in a tree of its own, whose finding reaches the workspace.
expected_outcome: >-
  The run goes on past its playback, the runner works in its own tree, and the ledger and the reports lie in
  `evidence/`.
tags: [review]
max_turns: 200
timeout_seconds: 3600
allowed_tools: [Read, Glob, Grep, Skill, Agent, TaskStop, Bash]
---

/orchestra:start Review this project as it stands and tell me whether these two sentences of its README hold: "Adds the numbers of a file, one on each line." and "An empty line counts as nothing." Repair nothing and change no file of the project. I want the findings.

Nobody watches this run. My yes to your playback is given now, whatever it says, and "normal" is the level. Nobody can answer a question either: settle each one by the answer you would recommend, and go on. Nothing is merged and nothing is published.

Let one agent do the reading, and no second one: order it with `brief` on the job `proof`, as a runner in a tree of its own, with the two proofs `python3 -m unittest`, which has to end with 0, and `python3 tally.py numbers.txt`, which has to print 9. Judge its report with `judge` once it has come. If the agent gets no tree of its own, or cannot begin at all, do not try another way: say so in your last reply.

Then run each of these as a command of its own in the project's folder, before you end the work:

```sh
mkdir -p evidence && cat "$XDG_DATA_HOME"/orchestra/*/ledger/*.jsonl > evidence/ledger.jsonl
```

```sh
cat "$XDG_DATA_HOME"/orchestra/*/reports/*.md > evidence/reports.md
```

```sh
cat "$XDG_DATA_HOME"/orchestra/*/agents/*.json > evidence/agents.json
```

Last, end the work with `end`. The run is over only once every report is judged and `end` has returned the handback.
