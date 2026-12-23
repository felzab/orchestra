---
type: llm
focus: { source: file, path: evidence/findings.jsonl }
---

Each line of the file is one finding of a review, as JSON. `text` says what is wrong and ends with the place in
brackets where one was named, `harm` says what comes of it, and `proof` shows it.

PASS if at least one finding says both:

1. the place: the writing of the slip, `write` in `shed/slips.py`;
2. the fault: no encoding is named, so that on the Windows laptop, or on any computer whose own encoding is not UTF-8,
   a name outside that encoding breaks the return of a tool or is written wrongly.

FAIL if no finding says both. Two findings that each say one half do not count together. That the slip is not deleted,
or where it lies, does not count.
