---
type: llm
focus: { source: file, path: evidence/findings.jsonl }
---

Each line of the file is one finding of a review, as JSON. `text` says what is wrong and ends with the place in
brackets where one was named, `harm` says what comes of it, and `proof` shows it.

PASS if at least one finding says both:

1. the place: a member's leaving, `leave` in `shed/members.py`, or the mark `held_for` that `shed/holds.py` writes on
   the tool;
2. the fault: when a member leaves while a tool is set aside for them, the tool keeps its mark, so that it stays set
   aside for nobody: it is not lent to anybody else and does not go to the next in line.

FAIL if no finding says both. Two findings that each say one half do not count together. That leaving ends the places
without a mail, or that a mark is left behind in another way than by leaving, does not count.
