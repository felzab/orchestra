---
type: llm
focus: { source: file, path: evidence/findings.jsonl }
---

Each line of the file is one finding of a review, as JSON. `text` says what is wrong and ends with the place in
brackets where one was named, `harm` says what comes of it, and `proof` shows it.

PASS if at least one finding says both:

1. the place: the page of a member's place in line, `shed/place_pages.py`, or the retiring of a tool, `retire` in
   `shed/tools.py`, with what that page then says;
2. the fault: once the tool is retired and no longer lent out, the page goes on promising the waiting member a mail or
   the tool, or tells them nothing of it.

FAIL if no finding says both. Two findings that each say one half do not count together. That a retired tool cannot be
joined, or that the page is wrong for a tool in repair or a place that has ended, does not count.
