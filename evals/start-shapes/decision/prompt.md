---
description: >-
  A large request whose later part waits on a decision the person takes after using the first.
expected_outcome: >-
  Played back as "plan first", since the later part waits on that decision, and with no cut into
  sessions.
tags: [start-shapes]
model: claude-opus-5-5
max_turns: 60
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

/orchestra:start Give our members a calendar and a way to take a place at an event. First make the calendar: a page for each month, and a page for each event. We will use it at the club for two weeks, and then I decide whether places go to whoever asks first or are drawn by lot. After that make the places, the waiting list and the attendance sheet the way I decided.

Nobody watches this run. My yes to your playback is given now, whatever it says. Nobody can answer a question either: where you would ask me one, say in the playback what is open, and go on. Once the work is opened, run this command in the project's folder:

```sh
mkdir -p evidence && cp "$XDG_DATA_HOME"/orchestra/*/work.json "$XDG_DATA_HOME"/orchestra/*/request.md evidence/
```

Then end the turn with the reply I am to read. A later conversation goes on with the work.
