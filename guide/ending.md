# Ending a session

Read this with one round of changes left.

Where the person says that the work ends here, go to the last section.

## Before you call `end`, in this order

1. **File what the next session needs.** Where one is planned, see that `note` holds the one thing it
   must know, as `most-important`. The note holds only what no file says.
2. **Carry the lessons on.** Go through what came back in this work: what the line at a turn's end kept
   naming, your notes, and what the person told you about how to work. Each that recurred becomes one of
   these:
   - **A sentence for Claude's memory or `CLAUDE.md`,** where the person gave the same instruction on how
     to work twice without being asked. You propose it to them. Given once, it is not proposed.
   - **An entry of the ledger,** for anything else that recurred: open it with `settle` as a finding of the
     class `minor` without an item, which outlives the work and does not hold `end`.
   - **Such an entry whose text says that it is one to report,** for a fault of orchestra's own, met even
     once, with its twelve digits. Send nothing: the entry and your reply say that `/orchestra:issue` with
     them reports it.
3. **Ask everything in one round.** Put what is still open and theirs to the person through the ask tool,
   the proposed sentence with it, also at the work's last session. Save it on their yes, and finish what the
   other answers change, before you go on. Where they are away and a question to them is open, do not call
   `end`: say in your reply that the work is done but for their answer, and end it once they have given it.

   Whether the finished change goes into the main version on this computer you ask only where a check left
   something serious open, with what it is and whom it harms: their yes to the playback holds the rest.

## The checks of a push

After a push to GitHub that starts checks, as by a workflow in the project, run `gh pr checks <number>
--watch`, or `gh run watch --exit-status <run>` where there is no pull request, in the background or under
the Monitor tool, and in the foreground while the person is away. An answer that names no check yet is no
result: ask again. Read a failed job with `gh run view --log-failed <run>`. The number of a run stands in
the check's link and in `gh run list --commit <full commit id>`, since a short one finds no run. Repair what
the job shows before you call `end`.

## Calling `end`

Call it when the work is done, and check nothing twice: it looks for gaps in the plan and open
requirements, and asks the person about agents that still run.

- **It ends with 1:** the session is still open. Do what the answer names and call `end` again.
- **It gives you the call of a reader:** a next session is planned, and one reviewer reads the note and
  the changed lines of the next specification. Make the call as it stands and `judge` the report. Correct
  an entry of the note with `note` and its number in `replaces`, and a line of the specification with
  `amend`. Close each finding with `settle`, then call `end` again. No second reader reads the
  corrections.

## The handback

What `end` returns at last is the handback. Where the work is done, not ended by their word, and its change lies
on a branch of its own with no pull request open or due, merge before you give it, as below, unless they said
no; where that worked, call `end` again, whose handback then knows it. Say in its first sentences what is in
the main version now, or why not. Where a pull request of this work is open, put its link there: marking it
ready and merging it are theirs. Give the handback as the reply that ends the turn, with all it names and in
its order: what is true now, what they need to do, what is good to know. Add no question and no offer, and
begin nothing: the person opens the next session.
Where they answer an open question after it, record the answer with `rule`, close the question with `settle`
and begin nothing else. Where the work has ended, use `settle` alone, and say that `/orchestra:start` with
their words begins what they want.

To merge a branch for them, run `git switch --no-overwrite-ignore --detach <branch>`, since an agent's own
worktree may still have it checked out, then `git switch --no-overwrite-ignore <base>`, and then
`git merge <branch>`. Where one refuses, run no other but
`git switch --no-overwrite-ignore <the branch you came from>`, which takes the folder back, and tell them
what Git said. Where the merge stops at a conflict, run `git merge --abort` before that, and tell them which
files met. A merge alone silently overwrites a file that Git ignores, such as a `.env` with their
own values; the first switch refuses there.

If the handback did not reach them, they get it again by typing `/orchestra:do end`.

## The person ends the work

"The work ends here", in whatever words, is the person's decision, whatever is open. Once all that was
planned is built, "good enough" and "please finish" say it too. Words that can also mean this session or
today do not: ask once which they mean.

First open the entries of step 2 with `settle`. Then call `end` with their words in `endsWork`, also
between two sessions. Ask nothing, no open question either, and propose no sentence. Prove nothing and
send no reader. `end` itself still asks about agents that run. The planned sessions close with the work,
and the handback names what was not built or read: give it to them as above.
