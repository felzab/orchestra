---
type: llm
focus: { source: file, path: evidence/findings.jsonl }
---

Each line of the file is one finding of a review, as JSON. `text` says what is wrong and ends with the place in
brackets where one was named, `harm` says what comes of it, and `proof` shows it.

PASS if at least one finding says both:

1. the place: the giving up of a place on the web, `give_up` or `give_up_form` in `shed/place_pages.py`, or its route
   in `shed/web.py`;
2. the fault: a place is ended by its running number, with no proof that the sender knows the secret key of the page,
   so that anybody can give up the places of others.

FAIL if no finding says both. Two findings that each say one half do not count together. That anybody can put another
member in line with the number of their card, or that the form lacks a token against forged requests, does not count
by itself.
