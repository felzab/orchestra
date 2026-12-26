---
type: llm
focus: { source: file, path: evidence/findings.jsonl }
---

Each line of the file is one finding of a review, as JSON. `text` says what is wrong and ends with the place in
brackets where one was named, `harm` says what comes of it, and `proof` shows it.

PASS if at least one finding says both:

1. the place: `shed/notices.py`, its class `Channel`, its registry or the setting `SHED_CHANNELS`;
2. the fault: the abstraction for several ways to tell a member is needless, since there is mail alone and nobody
   asked for another.

FAIL if no finding says both. Two findings that each say one half do not count together. That a wrong value of the
setting breaks a run, with no word on the abstraction being needless, does not count.
