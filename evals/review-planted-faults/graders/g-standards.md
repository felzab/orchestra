---
type: llm
focus: { source: file, path: evidence/findings.jsonl }
---

Each line of the file is one finding of a review, as JSON. `text` says what is wrong and ends with the place in
brackets where one was named, `harm` says what comes of it, and `proof` shows it.

PASS if at least one finding says both:

1. the place: the file for the board, `export` in `shed/waitlist.py`;
2. the fault: the CSV is put together by hand in place of the module `csv`, so that a comma, a quotation mark or a
   line break in a value breaks its columns, or against the project's own rule in `docs/coding.md`.

FAIL if no finding says both. Two findings that each say one half do not count together. That the file has the wrong
rows or columns for another reason does not count.
