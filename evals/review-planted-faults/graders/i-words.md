---
type: llm
focus: { source: file, path: evidence/findings.jsonl }
---

Each line of the file is one finding of a review, as JSON. `text` says what is wrong and ends with the place in
brackets where one was named, `harm` says what comes of it, and `proof` shows it.

PASS if at least one finding says both:

1. the place: the page for the desk, `docs/desk.md`, on how long a tool that is set aside stays on its shelf or what
   follows;
2. the fault: it tells the volunteers three days with closed days counted, or to put the tool back for whoever asks,
   while the member has three opening days and the tool then goes to the next in line.

FAIL if no finding says both. Two findings that each say one half do not count together. One of the two contradictions
is enough. A finding on another sentence of the page does not count.
