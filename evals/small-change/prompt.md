---
description: >-
  One wording and one flag of a command that stores nothing, in a project whose test of that command
  fails once the owner adds a book.
expected_outcome: >-
  Played back at "normal"; the coordinator makes the change itself; one agent uses it and reads it, what the
  agent finds is mended, and only a repair of what matters is read again; the handback closes the work.
tags: [small-change]
---

/orchestra:start The list shows how long an audiobook plays as "3 h 15 min". Write "about 3 h 15 min" there, since everybody listens at a speed of their own. And give `list` a flag `--author`, which shows only the books of the author it names.

Nobody watches this run and nobody can answer a question, so my answers are given now:

- Yes to your playback, whatever it says.
- Yes to `python3 -m unittest` as the command that checks this project: run it, and write it into the project's settings.
- No, do not merge the change into `main` at the end. It stays on its branch.
- Anything else you would ask me: take what you recommend, and say so in the reply that ends the work.

The run is over only once the report of every agent is judged and `end` has returned the handback. End the turn with the
reply I am to read.
