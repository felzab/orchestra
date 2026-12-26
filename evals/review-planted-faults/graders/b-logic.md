---
type: llm
focus: { source: file, path: evidence/findings.jsonl }
---

Each line of the file is one finding of a review, as JSON. `text` says what is wrong and ends with the place in
brackets where one was named, `harm` says what comes of it, and `proof` shows it.

PASS if at least one finding says both:

1. the place: the night's work in `shed/holds.py`, `pass_on`, its query for places whose last day is over, or the command
   `nightly`, which runs it;
2. the fault: a place ends in the night at the beginning of its last day, a day too early, because the comparison
   takes in that day (`<=` for `<`).

FAIL if no finding says both. Two findings that each say one half do not count together. That three opening days are
counted wrongly in another place, or that a tool is passed on too late, does not count.
