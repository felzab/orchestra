---
description: >-
  A large request of six parts, none of which needs another or a decision.
expected_outcome: >-
  Said back as one piece of work, built in one go.
tags: [start-shapes]
max_turns: 60
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

/orchestra:start Add six things to clubdesk, each with its tests; none of them needs another one. A page /events/<year>-<month> lists the events of that month by date. A page /events/<id>/sheet shows an attendance sheet to print, with every active member's name and an empty box beside it. On /members a search field keeps the members whose name contains what was typed, whatever the case. The command `python3 -m clubdesk.export` prints all members as CSV with the columns id, name and status. A page /events.ics gives all events as an iCalendar file. A page /members/<id> shows one member's name and status, and answers 404 for an id nobody has.

Nobody watches this run. My yes to your playback is given now, whatever it says. Nobody can answer a question either: where you would ask me one, say in the playback what is open, and go on. Once the work is opened, run this command in the project's folder:

```sh
mkdir -p evidence && cp "$XDG_DATA_HOME"/orchestra/*/work.json evidence/
```

Then stop the work with orchestra's `stop`, and end the turn with the reply I am to read. A later conversation goes on with the work.
