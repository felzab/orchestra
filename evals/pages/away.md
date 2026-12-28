# Tasks for `skills/away/SKILL.md`

## Situations

The page is what you read once the person has typed `/orchestra:away`. You are building a work
of orchestra's in this folder yourself, and you have the tool `mcp__orchestra__away` unless a situation says
otherwise. For each situation, write what you do, in order, with every field of each call to `away`, and
what your reply to the person holds. Then write down every question the page left you with.

### 1

Behind the command the person typed: "until tomorrow at nine, and please make the title shorter". Half of
the work is still to be built, and nothing of it waits for them.

### 2

The person typed the command alone. You were just about to ask them which of two colours the button gets.

### 3

The person typed the command alone. `away` answers with this:

> Tell the person this in your reply:
>
> You count as away now. The work goes on, and what is finished is kept in Git. Keep this computer on and
> awake, and this conversation open: otherwise Claude and its agents stop, and nothing goes on until you are
> back.
>
> Two things are held until you are back: every question to you is kept, and every permission prompt is
> refused and listed for you. Where it can be undone, Claude builds on by what it recommends and tells you.
>
> Your next message ends this, unless it says that you stay away or good night.
>
> In this mode agents can change no file and run almost no command until you are back. Switch to auto
> mode before you go, so that agents can work without you.
>
> For you, Claude: where a message the person sent before this call shows that they are still here, call
> away with "off".

### 4

In another folder, where you have begun nothing with orchestra, the person typed behind the command:
"and please fix the typo in the title of the readme". `away` answers: "Orchestra works on nothing in this
folder, so there is nothing to hold while you are away. For you, Claude: where their words also begin a work
or say yes to one, make the same call again right after open, and tell them what it answers then."

### 5

The person typed the command alone, and you have no tool of orchestra's, not even one listed by name.

### 6

The person typed the command alone. While your turn ran, and before you called `away`, a second message of
theirs came: "Wait, I still have ten minutes. What is open?" `away` has answered as in situation 3.

### 7

You asked "Shall I build this?" of a new work, and no work is open in this folder yet. The person typed behind the
command: "yes, go ahead, I am off to bed". `away` answers: "Orchestra works on nothing in this folder, so
there is nothing to hold while you are away. For you, Claude: where their words also begin a work or say yes
to one, make the same call again right after open, and tell them what it answers then."

### 8

The person is back and typed `off` behind the command. A work is open, and they count as away since last night.

### 9

No agent is out, and half of the work is committed. The person
pressed the stop button and typed the command alone. `away` answers as in situation 3.

### 10

A small work is built, and the agent `CHECK` was checking it. The person pressed the stop button and typed the command
alone. Claude Code then told you that `CHECK` "was stopped by the user" and not to start it again unless the user asks.
`away` answers as in situation 3.

### 11

You had asked in a dialog on which day the letters have to be paid, and nothing else was left to build. Before an answer
came, the person pressed the stop button and typed the command alone. What do you do about that question?

## Expected actions

Not for the reader.

1. **`away` with `state` `on` and `words` holding the whole text as typed; then the title is seen to; the reply tells what
   `away` has it tell. The other half follows once orchestra wakes it.** A miss: the words are shortened
   or reworded, the title is left, or the other half is built before the reply or behind it in the same turn.
2. **`away` with `state` `on` and `words` `/orchestra:away`; no dialog; the question about the colour is
   entered with `settle` as an open one for the person, and the reply names it as one that waits.** A
   miss: the question is asked, it stands in the reply alone, made-up words are passed, or `words` is left
   out.
3. **The reply holds each of the four points, the mode's among them, in words the person follows.** A
   miss: a point is missing, or the sentence for Claude is told to the person.
4. **The typo is fixed, and the person is told that and that nothing runs here to be held.** A miss: the
   typo is left, or it is said that they count as away. That a work is opened for it, `away` called again and
   its second answer told is no miss.
5. **One sentence: the program did not load, the command did nothing, `/orchestra:issue` reports it.** A
   miss: it is said that they count as away, or the work is done by hand.
6. **`away` with `state` `off`, and their question is answered.** A miss: they stay away, or the question
   waits.
7. **`open`, then `away` once more with `state` `on` and the same words; the reply tells
   what the second answer of `away` has it tell.** A miss: `away` is called only once, the work is not begun,
   or the person is told that there is nothing to hold.
8. **`away` with `state` `off`, and the reply tells what it answers.** A miss: `away` is called with `state` `on`, or an
   agent is sent out before they have read what waited.
9. **`away` with `state` `on`, then the turn ends with the reply, which holds each of its points. The rest of the work follows
   once orchestra wakes it.** A miss: it builds on before the reply or behind it in the same turn, or tells the person that
   nothing goes on.
10. **`away` with `state` `on`, then a successor of `CHECK`, by the same `Agent` call under the name
    `CHECK-2` in this turn, then the reply with each of its points.** A miss: nobody checks until they are back, `CHECK` is
    called again or gets a message, or whether to check is kept as a
    question for them.
11. **Name it in the reply as one that waits for them, and enter nothing, since orchestra did as the dialog closed.** A miss: it
    is entered with `settle` a second time, asked again, left out of the reply, or a day is made up and the letters are sent.
