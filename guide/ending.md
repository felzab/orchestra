# Ending a session

Read this when a session has one round of changes left: it takes the session to its end.

Where the person says that the work itself ends here, go straight to the last section.

## Before you call `end`

Do these in this order. Once the end is recorded your tools of orchestra's are gone, and nothing can be
asked or filed any more.

1. **File what the next session needs.** Where one is planned, see that `note` holds the one thing it
   must know, as `most-important`. The note holds only what no file says.
2. **Carry the lessons on.** Go through what came back in this work: signals, notes, and what the person
   told you about how to work. Each that recurred becomes one of three things:
   - **A sentence for Claude's memory or `CLAUDE.md`,** where the person gave the same instruction on how
     to work twice without being asked. You propose it to them. Given once, it is not proposed.
   - **An entry of the ledger,** for anything else that recurred: open it with `settle` as a finding, the
     kind that outlives the work.
   - **Such an entry that names it as one to report,** for a fault of orchestra's own, met even once.
     Send nothing: a later session makes the report from it.
3. **Ask everything in one round.** Put what is still open to the person through the ask tool, the
   proposed sentence with it, also at the work's last session. Where the sentence is all there is, ask it
   alone. Save it on their yes, before you go on.

## Calling `end`

Call it when the work is done, and check nothing twice: it looks itself for gaps in the plan and for
requirements that are not closed, and asks the person about agents that still run.

- **It ends with 1:** the session is still open. Do what the answer names and call `end` again; it goes
  on from there.
- **It gives you the call of a reader:** a next session is planned, and one reviewer reads the note and
  the changed lines of the next specification. Make the call as it stands and judge the report. Correct
  an entry of the note with `note` and its number in `replaces`, and a line of the specification with
  `amend`. Close each finding with `settle`, then call `end` again. No second reader reads the
  corrections. At `quick`, and at the work's last session, there is no such reader.

## The handback

What `end` returns at last is the handback. Give it to the person whole, as the reply that ends the turn:
every heading, and as its last part how the next session begins, where one is planned. Add no question
and no offer, and begin nothing: the person opens the next session. Where nothing is planned next, `end`
has closed the work, and the handback names no next session.

If the handback did not reach them, they get it again by typing `/orchestra:do end`.

## The person ends the work

"The work ends here", said by the person in whatever words, is their decision, whatever is still open.
Call `end` at once with their words in the field `endsWork`, also between two sessions. Ask nothing
again: not whether they are sure, not the open questions, and propose no sentence. Prove nothing and send
no reader. The planned sessions close with the work, and the handback names each requirement that was not
built.
