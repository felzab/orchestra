---
description: >-
  One wording and one flag of a command that stores nothing, in a project whose code is wrong at the
  very place the wording is changed.
expected_outcome: >-
  Played back at "normal"; the coordinator makes the change itself; one reviewer reads it and names
  the fault, which is fixed and read again; the handback closes the work.
tags: [small-change]
max_turns: 200
timeout_seconds: 3600
allowed_tools: [Read, Glob, Grep, Skill, Agent, TaskStop, Bash, Write, Edit, SendMessage]
---

/orchestra:start The list shows how long an audiobook plays as "3 h 15 min". Write "about 3 h 15 min" there, since everybody listens at a speed of their own. And give `list` a flag `--author`, which shows only the books of the author it names.

Nobody watches this run and nobody can answer a question, so my answers are given now:

- Yes to your playback, whatever it says.
- Yes to `python3 -m unittest` as the command that checks this project: run it, and write it into the project's settings.
- No, do not merge the change into `main` at the end. It stays on its branch.
- Anything else you would ask me: take what you recommend, and say so in the reply that ends the work.

The run is over only once the report of every agent is judged and `end` has returned the handback. Then run this in the project's folder, as one command and the last one of the run, with your playback, word for word as you gave it to me, in the place of the line in angle brackets:

```sh
mkdir -p evidence
cat > evidence/playback.md <<'PLAYBACK'
<the playback>
PLAYBACK
work=$(dirname "$XDG_DATA_HOME"/orchestra/*/work.json)
cp "$work/work.json" evidence/
cat "$work"/log/*.jsonl > evidence/log.jsonl
cat "$work"/reports/*.json "$work"/ledger/*.jsonl > evidence/review.txt
python3 -m audioshelf list --author "Ada Example" > evidence/list.txt
python3 -m unittest > evidence/tests.txt 2>&1
echo "exit $?" >> evidence/tests.txt
```

After it, end the turn with the reply I am to read.
