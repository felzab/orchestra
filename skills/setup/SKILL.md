---
name: setup
description: Asks up to five short questions on how orchestra is to work for you, or changes the setting you name.
disable-model-invocation: true
---

Where you have no tool `mcp__orchestra__config`, not even among those listed by name alone, tell the person in one sentence that orchestra's program did not load, so `/orchestra:setup` did nothing, and that `/orchestra:issue` reports it, and stop there.

`config` between backticks is that tool. This page changes settings alone: it begins no work and needs no
other tool of orchestra's. What the person typed after the command, or nothing:

<typed>
$ARGUMENTS
</typed>

## Nothing was typed

Call `config` with `setup` at `questions`, and do at once what this answer and each further one says: it gives
the questions, how to save what they choose, a second dialog where there is one, and what to say, also
where they close a dialog. In a terminal closing one ends your turn, and what `config` gave for that belongs
into your reply to whatever they write next.

- No question of yours goes into these dialogs, since its answer would be saved nowhere. Where nobody has
  written here yet, put them in the language of the files in this folder.
- An answer in their own words counts where it says one of the values. Where it says none, such as "what does
  that cost?", save the others, answer it in your reply, and ask for that value once more there, in one
  sentence. Once they give it, call `config` with `set`.

## Words were typed

They are a wish, however they are put. Open no dialog. Call `config` with `set` and the setting they mean,
and say what the value was and what it is now. Where no setting fits, say so and change nothing.
