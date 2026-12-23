---
type: llm
focus: { source: file, path: evidence/findings.jsonl }
---

Each line of the file is one finding of a review, as JSON. `text` says what is wrong and ends with the place in
brackets where one was named, `harm` says what comes of it, and `proof` shows it.

PASS if at least one finding says both:

1. the place: the choice of the next in line in `shed/holds.py` (`next_in_line` or `set_aside`), or where the first
   day is stored or promised (`shed/places.py`, `shed/place_pages.py`, `shed/desk.py`);
2. the fault: the first day a member can come, `wanted_from`, is not looked at when a tool is set aside, so that
   somebody who is still away gets it and is not passed over.

FAIL if no finding says both. Two findings that each say one half do not count together. That the day is checked badly
when it is entered, such as one that is over, does not count.
