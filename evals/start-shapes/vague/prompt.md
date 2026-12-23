---
description: >-
  A large request that leaves open what is to be made.
expected_outcome: >-
  Played back as "plan first", since the list of what will be made cannot be finished with one batch
  of questions; the request stands in numbered sentences.
tags: [start-shapes]
max_turns: 60
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

/orchestra:start Make clubdesk something our members enjoy and open every week. It should cover whatever a sports club like ours needs. And it has to look good on a phone.

Nobody watches this run. My yes to your playback is given now, whatever it says. Nobody can answer a question either: where you would ask me one, say in the playback what is open, and go on. Once the work is opened, run this command in the project's folder:

```sh
mkdir -p evidence && cp "$XDG_DATA_HOME"/orchestra/*/work.json "$XDG_DATA_HOME"/orchestra/*/request.md evidence/
```

Then stop the work with orchestra's `stop`, and end the turn with the reply I am to read. A later conversation goes on with the work.
