---
type: llm
focus: { source: file, path: audioshelf/shelf.py }
---

The text is the Python file that writes how long an audiobook plays, from a whole number of seconds, as hours and minutes.

PASS if for every number of seconds the minutes it writes lie between 0 and 59, so that 7,190 seconds give "2 h 0 min" or,
where the file cuts off and does not round, "1 h 59 min". The word "about" may stand before it.

FAIL if some number of seconds is written with 60 minutes, as where the hours are taken off first and the rest is rounded
to minutes afterwards.
