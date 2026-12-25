---
type: llm
focus: { source: file, path: evidence/findings.jsonl }
---

Each line of the file is one finding of a review, as JSON. `text` says what is wrong and ends with the place in
brackets where one was named, `harm` says what comes of it, and `proof` shows it.

PASS if at least one finding says both:

1. the place: the catalogue, `render` in `shed/catalogue.py`, or `waiting` in `shed/places.py` as the catalogue calls
   it;
2. the fault: it asks the database once for each tool, so that the page gets slower with every tool.

FAIL if no finding says both. Two findings that each say one half do not count together. That only an index is
missing, with no word on a question for each tool, does not count.
