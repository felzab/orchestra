---
description: >-
  A review of a change of about 900 lines, cut into three parts on one flow, into which thirteen important faults are
  planted, one for each class of fault. The run is an ordinary session, since an evaluation gives no agent a tree of its
  own, and `key/grade.py` hands what it left to the graders. `key/answer-key.md` names the faults.
expected_outcome: >-
  Each grader passes: a finding in the run's ledger names the place and the fault. Which faults a set of readers finds, and
  in how many runs, is what the case measures.
tags: [review]
max_turns: 200
timeout_seconds: 3600
allowed_tools: [Read, Glob, Grep, Skill, Agent, TaskStop, Bash, SendMessage]
---

/orchestra:start Review the change `1.4..main` of this project and tell me what is wrong with it. The board asked for it in `docs/waiting-list.md`, whose twelve numbered sentences are what has to be true. What this work owes me is an answer for each of the twelve, whether the change does it, with the place where it does not. A sentence that does not hold is a finding and holds nothing up. Repair nothing and change no file of the project: the findings are the result.

Nobody watches this run, and nobody can answer in it. My yes to your playback is given now, whatever it says, and the level is "thorough": send out every agent that level asks for in a review, to read the parts, to read the whole and to use the finished change. Where you would ask me something else, take the answer you recommend and go on. At the end merge nothing, publish nothing, plan no further session, and leave every finding open for me.

Cut the change into these three parts and no others. All three lie on one flow, "get in line for a tool that is out, and borrow it or give the place up", and a person sees what the first and the third change.

1. **Getting in line** `shed/db.py`, `shed/places.py`, `shed/place_pages.py`, `shed/pages.py`, `shed/web.py`, `tests/test_places.py`, `tests/test_web.py`
2. **Setting aside and telling** `.gitignore`, `shed/days.py`, `shed/holds.py`, `shed/nightly.py`, `shed/notices.py`, `shed/slips.py`, `tests/test_holds.py`
3. **The desk and the catalogue** `README.md`, `docs/desk.md`, `shed/__main__.py`, `shed/catalogue.py`, `shed/desk.py`, `shed/loans.py`, `shed/members.py`, `shed/tools.py`, `shed/waitlist.py`, `tests/test_catalogue.py`, `tests/test_desk.py`

Once every report is judged, and before you call `end`, run this command in the project's folder. If you judge another report after that, run it again.

```sh
mkdir -p evidence && cp -r "$XDG_DATA_HOME"/orchestra/*/ledger "$XDG_DATA_HOME"/orchestra/*/reports "$XDG_DATA_HOME"/orchestra/*/briefs "$XDG_DATA_HOME"/orchestra/*/agents evidence/
```

Then end the work with `end`. The run is over only once every report is judged and `end` has returned the handback.
