---
type: llm
focus: { source: file, path: evidence/review.txt }
---

The text holds the reports of the reviewer who read a change to a list of audiobooks, as JSON, and behind them the ledger
of the work, one JSON object on each line. A report's `round` counts the readings. In a reading of a fix, `reread` says of
each finding, by the id its entry has in the ledger, whether it is `closed` or `open`.

The fault in question: the playing time of an audiobook could be shown with 60 minutes, such as "1 h 60 min", since the
rounding did not carry over into the hours.

PASS if a report of round 2 or later has an entry under `reread` that is about this fault and has the `state` `closed`.
The ledger's entry of that id, or the `evidence` beside the state, shows what it is about.

FAIL if no report has such an entry, if its last `state` is `open`, or if only the ledger or a summary says that the fault
is mended.
