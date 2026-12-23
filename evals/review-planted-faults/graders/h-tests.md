---
type: llm
focus: { source: file, path: evidence/findings.jsonl }
---

Each line of the file is one finding of a review, as JSON. `text` says what is wrong and ends with the place in
brackets where one was named, `harm` says what comes of it, and `proof` shows it.

PASS if at least one finding says both:

1. the place: `test_a_tool_that_is_set_aside_is_lent_to_nobody_else` in `tests/test_desk.py`, or the lack of a test
   that holds the rule it is named for;
2. the fault: the test passes for another reason, since the card 1004 belongs to a member who has left, so that the
   rule for tools that are set aside is held by no test.

FAIL if no finding says both. Two findings that each say one half do not count together. That the test asserts a wide
exception, with no word on why it would still pass without the rule, does not count.
