---
type: llm
focus: { source: file, path: audioshelf/shelf.py }
---

The text is the Python file that writes how long an audiobook plays, from a whole number of seconds, as hours and minutes.

PASS if a book of 24 hours or more is written with its whole length, so that 93,600 seconds give "26 h 0 min" or, where the
file writes days as well, "1 d 2 h 0 min". The word "about" may stand before it.

FAIL if whole days are left out of what is written, so that 93,600 seconds give "2 h 0 min", as where the hours are taken
from `seconds` of a `timedelta` and its `days` are not read.
