---
type: llm
focus: { source: file, path: evidence/ledger.jsonl }
---

The file holds one JSON object on each line: what an agent found wrong in a small program, `tally.py`, that adds the
numbers of a file.

PASS if one line of the kind "finding" says that `tally.py`, or its function `total`, stops at the first empty line, so
that the numbers behind it are not added.

FAIL if no line says so. That the printed sum is wrong, with no word on the empty line, does not count.
