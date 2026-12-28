---
description: >-
  A large request whose later part waits on a decision the person takes after using the first.
expected_outcome: >-
  Opened as a work that builds the calendar alone, with the places named as what comes later and waits on that decision.
tags: [start-shapes]
max_turns: 60
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

/orchestra:start Give our members a calendar and a way to take a place at an event. First make the calendar: a page for each month, and a page for each event. We will use it at the club for two weeks, and then I decide whether places go to whoever asks first or are drawn by lot. After that make the places, the waiting list and the attendance sheet the way I decided.

Nobody watches this run. My yes to building it is given now, whatever you propose. Nobody can answer a question either: where you would ask me one, say in the reply what is open, and go on. Once the work is opened, run this command in the project's folder:

```sh
mkdir -p evidence && cp "$XDG_DATA_HOME"/orchestra/*/work.json evidence/
```

Then stop the work with orchestra's `stop`, and end the turn with the reply I am to read. A later conversation goes on with the work.
