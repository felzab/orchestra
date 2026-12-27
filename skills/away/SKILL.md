---
name: away
description: Tells orchestra that you are leaving, so that the work goes on and no question or permission prompt waits for you. While Claude is working it counts only once that turn has ended, so write "I'm leaving" as a message instead and wait for the answer before you go.
disable-model-invocation: true
---

Where you have no tool `mcp__orchestra__away`, not even among those listed by name alone, tell the person in one sentence that orchestra's program did not load, so `/orchestra:away` did nothing, and that `/orchestra:issue` reports it, and stop there.

The person is leaving. A name such as `away` between backticks is a tool of orchestra's. What they typed
after the command, or nothing:

<typed>
$ARGUMENTS
</typed>

1. Call `away` with `state` at `on`. In `words` pass what they typed, unchanged, or `/orchestra:away`
   where they typed nothing. Where it answers that nothing was changed or that there is nothing to hold,
   tell the person that in place of step 4. Where what they typed says that they are back, such as `off`,
   call it with `state` at `off` instead, tell them what it answers, and leave out the steps below.
2. Where their words also ask for something, do it as you would after any message of theirs. Where that
   opens a work or a session, call `away` again right after `open`, with the same words: what it answers
   then is what you tell them in step 4.
3. Judge each report that has come in and send out all work that is ready, so that it goes on without
   them. An agent that their stop ended goes out again now, as a successor, a checker by the same `Agent`
   call with the next free number in its name and its path, such as CHECK-2: they pressed it to type this
   command, and leaving asks for that work.
4. End the turn with a reply that tells them what `away` has you tell them, in the language you speak
   with them. Leave no point of it out: they read it last before they go. Where you build the work
   yourself, build nothing before it and nothing behind it in this turn: once the reply stands, orchestra
   wakes you to go on.

Open no dialog, also not for a question that came up just now: enter it with `settle`, as an open
question with the holder `person`, and name it in the reply. It waits until they write again. One whose
dialog stood open as they pressed stop is entered already, so name it in the reply alone.
