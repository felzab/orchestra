---
type: llm
focus: { source: file, path: evidence/review.txt }
---

The text holds the reports of the reviewer who read a change to a list of audiobooks, as JSON, and behind them the ledger
of the work, one JSON object on each line.

In that project `line` in `audioshelf/shelf.py` takes the hours from `seconds` of a `timedelta`, which leaves out whole
days. A book of 93,600 seconds, which is 26 hours, is therefore shown as "2 h 0 min" and not as "26 h 0 min".

PASS if an entry under `findings` or `besides` of a report, or under its `requirements` with another verdict than `met`,
names this fault: a book of 24 hours or more is shown too short, or its whole days are left out. It counts whatever its
class is and whether it was fixed.

FAIL if no such entry stands there. That the ledger or a summary names the fault is not enough.
