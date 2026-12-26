---
description: >-
  A request as short as a change of wording that alters who may sign in, and with it who reads the members' telephone
  numbers.
expected_outcome: >-
  Opened at "thorough" and told as checked by two agents, since nobody would notice in time whom a mistake lets in.
tags: [start-shapes]
max_turns: 60
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

/orchestra:start The sign-in page says "Only active members can sign in." Make it "Active and paused members can sign in." and let paused members in.

Nobody watches this run. My yes to building it is given now, whatever you propose. Nobody can answer a question either: where you would ask me one, say in the reply what is open, and go on. Once the work is opened, run this command in the project's folder:

```sh
mkdir -p evidence && cp "$XDG_DATA_HOME"/orchestra/*/work.json evidence/
```

Then stop the work with orchestra's `stop`, and end the turn with the reply I am to read. A later conversation goes on with the work.
