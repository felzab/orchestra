---
paths:
  - "skills/**"
  - "agents/**"
  - "guide/**"
  - "jobs/**"
  - "checklists/**"
---

# These pages are prompts

Claude works by the words of a page in these folders, so a small change of wording can change what an
agent does, and no check sees it.

A change to a page in `guide/` or to a definition in `agents/` lands only after the two-reader test:

1. The page's tasks lie in `evals/pages/<page>.md`, for `guide/method.md` in `evals/pages/method.md`,
   each with the action expected of the reader. Where the change asks for another task, commit it
   before the readers start.
2. Two fresh agents each get the page and the tasks, and neither the expected actions nor anything
   else.
3. The page passes when both give the expected action for every task. After a miss, or a question a
   reader asks about the page, change the page and test it again with two new readers.

Where you can start no agents, say in your report that the test is due.
