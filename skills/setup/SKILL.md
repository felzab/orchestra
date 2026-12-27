---
name: setup
description: Asks up to six short questions on how orchestra is to work for you, or changes the setting you name.
disable-model-invocation: true
---

Where you have no tool `mcp__orchestra__config`, not even among those listed by name alone, tell the person in one sentence that orchestra's program did not load, so `/orchestra:setup` did nothing, and that `/orchestra:issue` reports it, and stop there.

`config` between backticks is that tool. This page changes settings alone: it begins no work and needs no
other tool of orchestra's. What the person typed after the command, or nothing:

<typed>
$ARGUMENTS
</typed>

## Nothing was typed

1. Call `config` with `setup` at `questions`. Where it says to call it once more, do so at once.
2. Put the questions it gives into one dialog of the ask tool, unchanged and alone: no question of yours
   goes into the same dialog, since its answer would be recorded nowhere. In a chat held in another
   language translate them. Where nobody has written here yet, go by the language of the files in this folder.
3. Call `config` with `setup` at `done` and the answers right after the dialog, before anything else. An
   answer in their own words counts where it says one of the values. Where it says none, such as "what does
   that cost?", save the others, answer it in your reply, and ask for that value once more there, in one
   sentence. Once they give it, call `config` with `set`.
4. Where that call gives a second dialog, do steps 2 and 3 with it at once. You reply only after it.
5. Give the reply that `config` wrote, with its list, in the language of the chat.

Where the person closes a dialog, the first or the second, call nothing more and put none again. Say what
`config` last gave for this case in your next reply. In a terminal that is the reply to whatever they write
next. What they answered in a first dialog is saved by then.

## Words were typed

They are a wish, however they are put. Open no dialog. Call `config` with `set` and the setting they mean,
and say what the value was and what it is now. Where no setting fits, say so and change nothing. The same
holds for each such wish later in this conversation.
