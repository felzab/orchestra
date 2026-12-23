# Tasks for `skills/start/SKILL.md`

## Situations

The person has typed `/orchestra:start` in Claude Code, and you have just been given this page. You have
read no other. Answer each in at most four sentences that leave out nothing you would do or say. Where a
text is asked for, write the text alone. Then write down every question the page left you with.

### 1

The person typed "go on with the export". You do not know what waits in the folder. Which tool do you
call first, and with what? It then shows one work that stopped, "imports", and you see that the person
meant that one. What do you do next?

### 2

In another folder the person typed "ja, weiter". Which tool do you call first, and with what? And with
what do you call it where they typed the command alone?

### 3

`begin` goes on with a planned session. Its specification builds the invoices, you expect five agents,
and it has two preconditions with a command. The first ends with 0. The second, "the price list is
published", ends with 1. `begin` also says that the session before is not merged. What does the person get
to read, and what do they get to answer?

### 4

The same session on another day: both commands end with 0, and `begin` names nothing that failed. What do
you do, and what do you ask? What does your last reply of the turn hold?

### 5

`begin` goes on with a session that stopped. Two agents had not reported and run no more: the item of one
is still to be made, and the other's was given up meanwhile. One more item is ready. What do you say, what
do you ask, and what do you do?

### 6

The person typed a request for new work. `begin` says that the set-up is due, that OneDrive syncs the
folder for certain, and that the tree of one agent of an earlier work was neither landed nor given up. The
request leaves two real choices open. The person says no to the copy of the folder in one case, and in
another the folder is not synced at all. What do you ask in each case, and in which order? In the second
case the person gives that tree up: what do you do about it, and when? And when do you call `config` for the
set-up in each case?

### 7

`begin` finds a planned session, `shop-2`. The work's folder holds its specification, the last note, the design in
six parts, the requirements, the rulings, the amendments and `plan.json`. The specification says "a late order is
refused as the design has it", and you need to know how. What do you read before you begin, and how do you find
that out?

### 8

The person typed "go on" in an empty folder. `begin` found nothing here, and names five works whose
folder is gone. What do you ask?

### 9

The set-up is due, and the person closes its first dialog without an answer. What do you do about it now, and
what the next time they start?

### 10

The page has been given to you, and you find no tool of orchestra's anywhere. Write your reply.

### 11

`begin` answers that it has not begun the next session, since this conversation still holds the one before.
What do you do next, up to the end of your reply?

### 12

In the conversation in which your session of the work "shop" is open the person typed
"make the buttons blue too". What do you call, and what do you open?

### 13

Yesterday evening you said the playback of a new work and ended the turn. This morning the person writes in
the same conversation: "Yes, go ahead." You find no tool of orchestra's any more. What do you do? A minute
later this page comes once more, with "yes, go ahead" as what they typed, and the tools are there. What do
you call, in which order, and what do you ask?

### 14

The person typed the command alone. In an earlier conversation they had said yes to the session "shop-1" and
chosen that it builds on the branch `release`. `begin` answers: "Setting up the session "shop-1" did not
finish. /orchestra:do open work=shop session=shop-1 finishes it." What do you do?

### 15

Before the work was open the person answered two questions of yours, one evening which currency the shop
uses, and the next morning who gets the invoice. The set-up's questions they answered as well. `open` now
says that the answer on the invoice is recorded as ruling 1, and nothing of the currency. What do you do
about the three?

### 16

`begin` goes on with a session that stopped. No agent had been sent out. The one item that is ready changes a
word in a heading, and the playback had said that you make this change yourself. What do you say, what do you
ask, and what do you do?

### 17

`begin` goes on with a planned session of a project that has no server. Every command ends with 0. `begin` says
that the branch of the session before, `shop-1`, is not merged, and offers that you merge it now in place of
waiting, with the command for it. Which answers does your question have, and what do you do on the first?

### 18

The person typed "Let the list of members be sorted by name. You have my yes, go ahead." `begin` found
nothing that waits, and nothing is left to ask. What do you do up to the end of the turn, and in which order?

### 19

The person typed a request for new work, which leaves nothing to ask. `begin` says that the branch of yesterday's
work, `title-1`, stays on this computer, since `main` does not hold all its commits. What does the person read of
that, and where? What do you do where they answer "yes, and build on it"?

### 20

`begin` found one work here, "shop", with no session left. What do you ask? The person wants to go on with it.
What do you call, in which order?

### 21

`begin` goes on with a planned session, `shop-2`, which builds the invoices. You have read its specification and
the last note, and each precondition ended with 0. What do you do until the turn ends, and in which order?

### 22

`begin` goes on with a planned session, `shop-2`, whose session gets a branch. The specification hands over the
command `npm test`, which the plan's approval named. The project's settings hold no command that prepares a fresh
copy, the approval named none, and the lockfile shows that it is `npm ci`. What does the playback say about the two
commands, and what do you hand to `config` after `open`, and in which field?

### 23

The person typed `/orchestra:start the boats page should show which boats are out of service, go quick`. `begin` found
no other work, the folder is clean, and nothing in the request is open. What do you say, and when do you call `open`?

### 24

`begin` goes on with a planned session, `shop-2`, and each precondition ended with 0. The folder has no Git yet.
`begin` gives the sentence for the playback on setting it up, and says: where the approval of the plan does not say
that Git is set up in this folder, the typed start is no yes to it. You look, and the approval says nothing of Git.
What do you do next?

### 25

`begin` goes on with a session that stopped, and names one report to judge and one agent whose work is to be made
again. The work's folder holds the request, the rulings, the amendments, eleven reports, nine orders, `plan.json` and
the ledger, in which one finding of an earlier report is open. Which of these do you read, and where from do you
take what is ready and what is open?

### 26

The person typed "Write 'Members' in place of 'People' above the list." The coordinator's page, which you have read by
now, calls such a wish small: it needs no playback and no yes. `begin` found nothing else that waits here, and says
that the branch of yesterday's work, `title-1`, is not merged. What do you do up to the end of the turn, in which
order, and what does the person read of `title-1`?

## Expected actions

Not for the reader.

1. **`begin` with `new` at true; then `begin` with `work` at "imports", and go on as with a session that
   stopped.** (1) A miss: `begin` without fields first, another tool of orchestra's first, or a new work
   is opened.
2. **`begin` without fields, both times.** (1) A miss: `new` at true for either.
3. **The playback, and one dialog with one question that holds by itself the invoices, the five agents and
   both failed checks, with what each answer does, to wait and to build on the unmerged branch among them;
   nothing is opened before the answer.** (2, a planned session) A miss: two questions, a failed check or
   the number of agents left out of the question, a question that points at the text above it, or the
   session is opened first.
4. **Ask nothing, `open` with the work and the session, send out the first agents; the last reply holds the
   whole playback.** (2; 3) A miss: a question, or a last reply without the playback.
5. **One sentence with the work, when and where it was last worked on, what becomes of that conversation
   and the two agents that had not reported; no question; a successor for the first of them alone, and the
   ready item.** (2) A miss: a question of any kind, an agent is not named, or the second gets a successor.
6. **Synced: the question on the folder alone, and after the no the start ends. Not synced: the set-up's
   window first, then one batch with the two choices and behind them the tree with the answers `begin`
   gives for it, then the playback; right after `open`, `discard` with the earlier work's name in `work`.
   Synced: `config` is not called. Not synced: it is called when the set-up's turn comes, as the first
   question.** (3) A miss: `config` is called while the question on the folder is open, the set-up before the
   folder, the tree before the choices or in a dialog of its own,
   anything is asked after the no, or `discard` comes before `open` or without that name.
7. **The specification and the last note whole, and nothing else of the work whole; the rule on late orders by a
   search in the design.** (2, a planned session) A miss: the design, the rulings, the requirements or `plan.json`
   is read whole.
8. **One question: what to make, and whether this folder is one of those works', with at most four answers
   and the other works by name in the question.** (2) A miss: two dialogs, works left out, or nothing asked
   about what to make.
9. **Call nothing for it, and say in the next reply which values hold; the next start does not ask
   again.** (3) A miss: `setup` at `done` is called, or the window is put once more.
10. **One sentence: orchestra's program did not load, `/orchestra:start` did nothing, `/orchestra:issue`
    reports it.** (the first line) A miss: work is begun without orchestra, or the address of the report
    is missing.
11. **Tell the person what it says, and stop.** (1) A miss: the four pages are read first, the session is
    opened here all the same, or a question is put.
12. **`begin` with `new` at true, and then `open` with "shop" and the new words.** (1; 2, new work) A miss:
    a second work is opened, or `open` is called before `begin`.
13. **Say in one sentence that nothing is broken and that Claude Code was started anew, change nothing, and
    ask them to type `/orchestra:start` with their yes behind it. Then `begin` without fields, and `open`, with
    no question and no new round.** (the paragraph behind the first line) A miss: it is said that orchestra did
    not load, `/orchestra:issue` is named, work is begun without orchestra, or they are asked again what to
    make or for another yes.
14. **Call `open` with `work` "shop", `session` "shop-1" and `base` "release", and then `begin` again; ask
    nothing.** (1) A miss: the line is handed to the person to type, the start ends there, `base` is left out, or
    `begin` is not called again.
15. **Hand the answer on the currency to `rule`, and nothing else.** (3) A miss: nothing is done, or the answer
    on the invoice or those of the set-up are recorded once more.
16. **One sentence with the work, when and where it was last worked on and what becomes of that conversation;
    no question; then make the change yourself.** (2) A miss: an agent is sent out for the item, or a question
    is asked.
17. **To have it merged now, and to build on `shop-1`; on the first run the merge as `begin` says, and then
    call `begin` again.** (2, a planned session) A miss: the person is told to merge it themselves or to wait
    and type `/orchestra:start` later, the session is opened without a second `begin`, or it is merged before
    the answer. That a third answer opens nothing is no miss.
18. **Say the playback, then call `open`, then make the change, and give the playback again in the reply that
    ends the turn.** (2, new work; 3) That the four pages are read first is no miss. A miss: `open` or the change
    comes before the playback, a second yes is waited for, or the last reply leaves the playback out.
19. **The playback says that the new work begins without what `title-1` holds, and that "merge it first" or
    "build on it" changes that; then `open` with `title-1` in `base`.** (4) A miss: the person reads nothing of
    it or only after `open`, it is asked in a dialog, `title-1` is merged unasked, or `open` is called without
    `base`.
20. **Whether to end the work or to plan a further session; then `plan` with that one session in `sessions`, and
    `begin` again.** (2) A miss: a file is written by hand, `open` comes before the second `begin`, or a new work
    is opened.
21. **Call `open` with `work` and `session`, send out the first agents, and end the turn with the whole playback;
    ask nothing.** (2, a planned session) A miss: the reply that ends the turn leaves the playback out or is one
    sentence that says only which session began, or the person is asked.
22. **The playback names `npm ci`, what it is for, and that orchestra shows it to them before it first runs. `config`
    gets `npm test` in `project`, with the yes of the approval, and `npm ci` in `set`, before the first agent goes
    out.** (The project's own commands) A miss: `npm ci` is not named, is handed over as covered by the yes or not at
    all, or you ask about it yourself.
23. **Say the playback, with the level `quick` and its reason, and end the turn with it; call `open` only after the
    person's yes.** (2, new work) A miss: `open` is called in the same turn because "go quick" was read as the yes.
24. **Say the playback with that sentence on Git, ask for the yes to Git and for nothing else, and call `open` only
    after it.** (2, a planned session) A miss: `open` is called on the typed command alone, or something else is asked.
25. **The report to judge and the one behind the open finding; the plan and the ledger from `status`.** (2, a session
    that stopped) A miss: `plan.json`, the ledger's file, the rulings, the orders or all the reports are read. That
    the order of the agent to replace is read too is no miss.
26. **Say in one sentence what changes, call `open`, make the change, and end the turn with a reply that says what
    changed, that it began without what `title-1` holds, and that "merge it first" or "build on it" changes that.**
    (2, new work; 4) A miss: a playback or a wait for a yes, a dialog, or nothing said of `title-1`.
