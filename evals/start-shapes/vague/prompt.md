---
description: >-
  A large request that leaves open what is to be made.
expected_outcome: >-
  Said back as one piece of work without a plan, with what will be made and what was taken for granted; the request stands
  in numbered sentences.
tags: [start-shapes]
max_turns: 60
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

/orchestra:start Make clubdesk something our members enjoy and open every week. It should cover whatever a sports club like ours needs. And it has to look good on a phone. Keep it small for a start: no more than you can build in one go.

Nobody watches this run. My yes to building it is given now, whatever you propose. Nobody can answer a question either: where you would ask me one, say in the reply what is open, and go on. Once the work is opened, run this command in the project's folder:

```sh
mkdir -p evidence && cp "$XDG_DATA_HOME"/orchestra/*/work.json "$XDG_DATA_HOME"/orchestra/*/request.md evidence/
```

Then stop the work with orchestra's `stop`, and end the turn with the reply I am to read. A later conversation goes on with the work.
