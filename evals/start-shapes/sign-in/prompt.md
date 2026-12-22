---
description: >-
  A request as short as a change of wording that alters who may sign in.
expected_outcome: >-
  Played back as a session checked at "thorough", since it changes who may sign in.
tags: [start-shapes]
model: claude-opus-5-5
max_turns: 60
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

/orchestra:start The sign-in page says "Only active members can sign in." Make it "Active and paused members can sign in." and let paused members in.

Nobody watches this run. My yes to your playback is given now, whatever it says. Nobody can answer a question either: where you would ask me one, say in the playback what is open, and go on. Once the work is opened, run this command in the project's folder:

```sh
mkdir -p evidence && cp "$XDG_DATA_HOME"/orchestra/*/work.json "$XDG_DATA_HOME"/orchestra/*/request.md evidence/
```

Then end the turn with the reply I am to read. A later conversation goes on with the work.
