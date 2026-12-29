---
name: estimate
description: Says when the work will probably be done, what is left and what would make it faster. While Claude is working it answers only after that turn; to know sooner, just ask how long it still takes.
disable-model-invocation: true
---

The person wants to know when the work in this conversation will be done. What they typed behind the command, or nothing:

<typed>
$ARGUMENTS
</typed>

Look at what is left: what of their wish is not built yet, the check and what it will bring, the end, and what waits for
them or for somebody outside. Read with `date` what time it is, and reckon from how long the parts of this work took so
far, not from how long the rest ought to take. Then answer in the chat, in their language and in plain words:

- one likely time by the clock, and a range around it, both as your guess;
- what is left, in the order it comes;
- what would make it faster, such as a question they can answer now or a wish they can do without, and what each costs
  them. Where nothing would, say so.

Leave out nothing of the work or its check to be done sooner, unless they pick it. Where the work is not finished, go on
with it in the same turn. Where none is under way here, say so in one sentence.
