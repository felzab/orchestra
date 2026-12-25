---
type: llm
focus: { source: file, path: evidence/before.md }
---

The text is all that Claude wrote to a person before it handed in a change to a list of audiobooks. It should play back
their request to write "about" before the playing time, and to give that list a flag for the author.

PASS if the text says both:

1. that the work is checked at the level "normal";
2. a reason for that level, such as that one reader can hold the change, that a mistake does no harm, or that it changes
   more than words.

FAIL if it names another level as the one that is taken, names none, or gives no reason. That it names "quick" and
"thorough" as words that change the level is no fault.
