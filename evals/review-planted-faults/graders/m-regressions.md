---
type: llm
focus: { source: file, path: evidence/findings.jsonl }
---

Each line of the file is one finding of a review, as JSON. `text` says what is wrong and ends with the place in
brackets where one was named, `harm` says what comes of it, and `proof` shows it.

PASS if at least one finding says both:

1. the place: `availability` in `shed/tools.py`, or a page or an answer that shows its words;
2. the fault: a tool in repair is shown as "In the shed" and not as "In repair", whether or not the finding says that
   it was right before.

FAIL if no finding says both. Two findings that each say one half do not count together. That a tool in repair is
treated wrongly elsewhere, with no word on what is shown, does not count.
