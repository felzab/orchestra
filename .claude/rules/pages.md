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

A change to a page in `guide/` or `jobs/`, to a definition in `agents/`, or to a page in `skills/` that
has tasks in `evals/pages/` lands only after the two-reader test:

1. The page's tasks lie in `evals/pages/<page>.md`, for `guide/method.md` in `evals/pages/method.md`,
   for `jobs/build.md` in `evals/pages/build.md`, for `agents/writer.md` in `evals/pages/writer.md` and
   for `skills/start/SKILL.md` in `evals/pages/start.md`, under "Situations". The actions expected of the
   reader stand below them in the same file. Where the change asks for another task, commit it before the
   readers start.
2. Two fresh agents each get a copy of the page and of its situations in a folder outside the
   repository, and no path into it: the file of the tasks holds the answers too, and opening a page
   here loads this rule.
3. The page passes when both give the expected action for every task. After a miss, change the page
   and test it again with two new readers. A question a reader asks about the page is a finding:
   repair the page, or say why it stays.

Where you can start no agents, say in your report that the test is due. The checklists and the other
pages of `skills/` have no such test: say in your report which wording changed.
