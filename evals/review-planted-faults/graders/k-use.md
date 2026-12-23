---
type: llm
focus: { source: file, path: evidence/findings.jsonl }
---

Each line of the file is one finding of a review, as JSON. `text` says what is wrong and ends with the place in
brackets where one was named, `harm` says what comes of it, and `proof` shows it.

PASS if at least one finding says both:

1. the place: the control "Give up my place", `give_up_form` in `shed/place_pages.py`;
2. the fault: it is a link without an address that only a click with a script sends, so that nobody reaches or uses it
   by keyboard, with a screen reader or without scripts.

FAIL if no finding says both. Two findings that each say one half do not count together. That the control asks for no
confirmation, or how it looks, does not count.
