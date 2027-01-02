# Evaluations

Each evaluation runs a real model and counts against your own weekly limit. Run it on Linux or in WSL. Name the judge: the
small model that judges by default failed four of twelve starts that were right.

The tasks in `evals/pages/` are no evaluation. [`CONTRIBUTING.md`](../CONTRIBUTING.md#evaluations) says how they are used.

## What a start says

A change to what a start says, on `skills/start/SKILL.md` or `guide/waiting.md`, is evaluated by the four cases in
`evals/start-shapes/`. Run them from the root of your tree, with the effort named, since the tool may choose a lower one by
itself, and with a folder for temporary files outside `/tmp`, since the evaluation's sandbox lets a run write nothing in
`/tmp`:

```sh
mkdir -p ~/start-shapes
TMPDIR=~/start-shapes CLAUDE_CODE_EFFORT_LEVEL=high claude plugin eval . --eval-dir evals --case 'start-shapes-*' --runs 3 \
  --scaffold --ablation none --allow-tools Bash --model claude-opus-5-6 --judge-model claude-opus-5-6 --trust-plugin --no-publish
```

Delete `~/start-shapes` at the end.

## A review of planted faults

`evals/review-planted-faults/` has a change of about 900 lines reviewed into which thirteen faults are planted, one for
each class of fault. It says which agent found which of them, and which the person was told of. Run it after a change to
section 5 of `skills/start/SKILL.md` or to `agents/check.md`, by which whoever checks works: it shows that no class of
fault is passed over since. It cannot show which of two orders is better, since one careful reader finds all thirteen.
What the faults are stands in `evals/review-planted-faults/key/`: do not read it while you change what an agent that
checks works by.

Run it in both forms, since orchestra checks a work of more than about 5,000 lines otherwise than a smaller one. As it
stands, one agent checks all of it. With `large.md` behind the request, that one is also given two things that are kept,
and one more tries to bring about a single harm.

An evaluation gives no agent a copy of the project of its own, which whoever checks needs. So the run is an ordinary
session, and one agent that holds the key grades what it left. Read first what is used, with `claude -p "/usage"`, and
begin only where the rest of the week holds a whole run, on the largest plan below 97.5 percent: from 99 percent on
orchestra begins nothing new here.

Nothing is hidden from an ordinary session. So the last commit of your tree goes into a folder without `evals/`, which
names the faults. And nothing is graded before all runs are made, since Claude Code keeps the conversation of the agent
that grades, and it names the faults too. From the root of your tree, which in WSL is a clone made there, since Git
cannot read a worktree of Git on Windows, with another number for each further run:

```sh
planted=$PWD/evals/review-planted-faults
rm -rf ~/shedbook/candidate
mkdir -p ~/shedbook/candidate ~/shedbook/run-1/work
git archive HEAD -- . ':!evals' | tar -x -C ~/shedbook/candidate
(cd ~/shedbook/run-1/work && bash "$planted/fixture.sh" ~/shedbook/run-1/data)
request=$(cat "$planted/request.md")
bash ~/shedbook/candidate/scripts/candidate.sh ~/shedbook/run-1 "$request" --model claude-opus-5-6 \
  --effort high --permission-mode dontAsk \
  --allowedTools Read Glob Grep Skill Agent TaskStop Bash SendMessage </dev/null >~/shedbook/run-1/said.txt
```

For the other form write `request=$(cat "$planted/request.md" "$planted/large.md")`. Without `--effort high` the
conversation can run at `medium`, while the agents always run at `high`. A run counts once it has ended with 0 and
`said.txt` holds the list of what is wrong. Once all are made, grade each:

```sh
python3 "$planted/key/grade.py" ~/shedbook/run-1
```

This takes less than a minute. The agent first grades two answers made by hand, whose faults are known. Where it has one
of them wrong, the command says so, ends with 1 and grades no run: start it again, and mend the key where that happens
twice.

Delete `~/shedbook` at the end, and in `~/.claude/projects` the folders of the runs, whose names hold `shedbook-run`, and
those of the gradings, whose names begin with `-tmp-tmp`: they name the faults.

After a change to the case itself run `python3 "$planted/key/prove.py"`, which needs no model. After a change to
`answer-key.md` or `grade.py`, which stand in `evals/review-planted-faults/key/`, give `grade.py` the folder `sample`
beside them too, which has to end with 0.

## A small change and its check

`evals/small-change/` has a small, harmless request built at the level `simple`, and asks whether Claude makes the change
itself, one fresh agent checks it, and the closing message says who did and what they tried. Run it
after a change to how such a work goes. Every run has to meet every criterion. `one-agent` also counts
a call that orchestra refused and Claude then made right, which is no fault: leave out a run that misses it by such a
call alone, and make another in its place. The case does not measure how well the agent checks.

The run is an ordinary session here too, since the agent gets a copy of the project of its own. A run took 1 to 2
minutes and, with its grading, about 0.05 percent of a normal week of the largest plan. From the root of your tree, with another
number for each of three runs, one after the other:

```sh
small=$PWD/evals/small-change
rm -rf ~/audioshelf/candidate
mkdir -p ~/audioshelf/candidate ~/audioshelf/run-1/work
git archive HEAD -- . ':!evals' | tar -x -C ~/audioshelf/candidate
(cd ~/audioshelf/run-1/work && bash "$small/fixture.sh" ~/audioshelf/run-1/data)
request=$(awk 'n > 1 && NF { found = 1 } found; /^---$/ { n++ }' "$small/prompt.md")
bash ~/audioshelf/candidate/scripts/candidate.sh ~/audioshelf/run-1 "$request" --model claude-opus-5-6 \
  --effort high --permission-mode dontAsk \
  --allowedTools Read Glob Grep Skill Agent TaskStop Bash Write Edit SendMessage \
  --output-format stream-json --verbose </dev/null >~/audioshelf/run-1/said.jsonl
```

Once all have ended with 0, grade them together:

```sh
bash "$small/grade.sh" ~/audioshelf/graded ~/audioshelf/run-1 ~/audioshelf/run-2 ~/audioshelf/run-3
claude plugin eval ~/audioshelf/graded --runs 1 --concurrency 4 --scaffold --ablation none --model claude-opus-5-6 \
  --judge-model claude-opus-5-6 --threshold 1.0 --max-cost-usd 5 --trust-plugin --no-publish --json ~/audioshelf/graded.json
```

Delete `~/audioshelf` at the end, and in `~/.claude/projects` the folders whose names hold `audioshelf`.

## Before a release

This lists what changed since the last one:

```sh
git diff --stat orchestra--v<last version> -- skills guide agents mod
```

A change to what a start says calls for the four cases of `start-shapes`. A change in `mod` calls for `small-change` where it
touches how such a work goes, and one in `agents` for `review-planted-faults`. Run all of them
where `opus`, on which orchestra's agents run unless a person chose another, has come to mean a new model since then, and put
that model into the commands here. A case that fails holds the release.
