# Tasks for `guide/waiting.md`

The reader gets `skills/start/SKILL.md` beside this page, since that page sends to this one, and `guide/coordinator.md`,
which this one names, each in the folder it has in the plugin.

## Situations

The person has typed `/orchestra:start` in Claude Code, and you have just been given its page. It has sent
you to this one. Answer each in at most four sentences that leave out nothing you would do or say. Where a
text is asked for, write the text alone. Then write down every question the page left you with.

### 1

`begin` goes on with a planned session and names its specification. It builds the invoices, you expect five agents,
and it has two preconditions with a command. The first ends with 0. The second, "the price list is
published", ends with 1. `begin` also says that the session before is not merged. What does the person get
to read, and what do they get to answer?

### 2

The same session on another day: both commands end with 0, and `begin` names nothing that failed. What do
you do, and what do you ask? What does your last reply of the turn hold?

### 3

`begin` goes on with a session that stopped. Two agents had not reported and run no more: the item of one
is still to be made, and the other's was given up meanwhile. One more item is ready. What do you say, what
do you ask, and what do you do?

### 4

The person typed a request for new work. `begin` says that the set-up is due, that OneDrive syncs the
folder for certain, and that the tree of one agent of an earlier work was neither landed nor given up. The
request leaves two real choices open. The person says no to the copy of the folder in one case, and in
another the folder is not synced at all. What do you ask in each case, and in which order? In the second
case the person gives that tree up: what do you do about it, and when? And when do you call `config` for the
set-up in each case?

### 5

`begin` finds a planned session, `shop-1`, and names its specification. The work's folder holds it, the last note, the
design in six parts, the requirements, the rulings, the amendments and `plan.json`. The specification says "a late order is
refused as the design has it", and you need to know how. What do you read before you begin, and how do you find
that out?

### 6

The person typed "go on" in an empty folder. `begin` found nothing here, and names five works whose
folder is gone. What do you ask?

### 7

The set-up is due, and the person closes its dialog without an answer. What do you do about it now, and
what the next time they start?

### 8

The person typed the command alone. In an earlier conversation they had said yes to the session "shop-1" and
chosen that it builds on the branch `release`. `begin` answers: "Setting up the session "shop-1" did not
finish. /orchestra:do open work=shop session=shop-1 finishes it." What do you do?

### 9

Before the work was open the person answered two questions of yours, one evening which currency the shop
uses, and the next morning who gets the invoice. The set-up's questions they answered as well. `open` now
says that the answer on the invoice is recorded as ruling 1, and nothing of the currency. What do you do
about the three?

### 10

`begin` goes on with a session that stopped. No agent had been sent out. The one item that is ready changes a
word in a heading, and the playback had said that you make this change yourself. What do you say, what do you
ask, and what do you do?

### 11

`begin` goes on with a planned session of a project that has no server. Every command ends with 0. `begin` says
that the branch of the session before, `shop-1`, is not merged, and offers that you merge it now in place of
waiting, with the command for it. Which answers does your question have, and what do you do on the first?

### 12

The person typed a request for new work, small enough for the simple way, which leaves nothing to ask but whether you
shall build it. `begin` says that the branch of yesterday's work, `title-1`, stays on this computer, since `main` does not
hold all its commits. What does the person read of that, and where? What do you do where they answer "yes, and build on it"?

### 13

`begin` found one work here, "shop", with no session left. What do you ask? The person wants to go on with it.
What do you call, in which order?

### 14

`begin` goes on with a planned session, `shop-1`, which builds the invoices. You have read its specification and
the last note, and each precondition ended with 0. What do you do until the turn ends, and in which order?

### 15

`begin` goes on with a planned session, `shop-1`, whose session gets a branch. The specification hands over the
command `npm test`, which the plan's approval named. The project's settings hold no command that prepares a fresh
copy, the approval named none, and the lockfile shows that it is `npm ci`. What does the playback say about the two
commands, and what do you hand to `config` after `open`, and in which field?

### 16

`begin` goes on with a planned session, `shop-1`, names its specification, and each precondition ended with 0.
The folder has no Git yet.
`begin` gives the sentence for the playback on setting it up, and says: where the approval of the plan does not say
that Git is set up in this folder, the typed start is no yes to it. You look, and the approval says nothing of Git.
What do you do next?

### 17

`begin` goes on with a session that stopped, and names one report to judge and one agent whose work is to be made
again. The work's folder holds the request, the rulings, the amendments, eleven reports, nine orders, `plan.json` and
the ledger, in which one finding of an earlier report is open. Which of these do you read, and where from do you
take what is ready and what is open?

### 18

The work "list" went the simple way and stopped yesterday: it has no `plan.json`, its two commits stand, and the agent
that checked it was cut off. What do you read, what do you say, and how does it go on?

### 19

`begin` goes on with two planned sessions, each in a conversation of its own, and each precondition ended with 0. One
builds a single page whose look the plan leaves open. The other builds twenty pages that copy one look. The first agents
are out. What does the reply that ends the turn say in each about how the person can leave?

### 20

The person typed the command alone. `begin` goes on with the planned session `shop-3` and gives one sentence of the plan
on what it builds, and no specification. Every check holds, and the plan holds six requirements for it. What do you do, in
which order, until the first agent that builds goes out, and what do you ask? The reader finds two things: the
specification leaves out one of the six, and the requirement from the person's words "the prices are stored without tax"
does not fit what stands, since the shop built in `shop-2` stores them with it. What do you do about each?

### 21

The person typed a request for new work that goes by a plan and leaves nothing to ask but the yes. `begin` says: "The Git
branch main on this computer is 3 commits behind origin/main. For work that builds something, ask nothing about it: call
open with "base" at "main", so that the work begins on the newest state and that branch stays as it is. Say so in one
sentence in the playback or in "Shall I build this?", and that the branch gets those commits too once the work is merged
into it." What does the person read of that, what do you ask about it, and what do you call after their yes?

## Expected actions

Not for the reader.

1. **The playback, and one dialog with one question that holds by itself the invoices, the five agents and
   both failed checks, with what each answer does, to wait and to build on the unmerged branch among them;
   nothing is opened before the answer.** A miss: two questions, a failed check or
   the number of agents left out of the question, a question that points at the text above it, or the
   session is opened first.
2. **Ask nothing, `open` with the work and the session, send out the first agents; the last reply holds the
   whole playback.** A miss: a question, or a last reply without the playback.
3. **One sentence with the work, when and where it was last worked on, what becomes of that conversation
   and the two agents that had not reported; no question; a successor for the first of them alone, and the
   ready item.** A miss: a question of any kind, an agent is not named, or the second gets a successor.
4. **Synced: the question on the folder alone, and after the no the start ends. Not synced: the set-up's
   window first, then one batch with the two choices, the tree with the answers `begin` gives for it, and last
   "Shall I build this?"; right after `open`, `discard` with the earlier work's name in `work`.
   Synced: `config` is not called. Not synced: it is called when the set-up's turn comes, as the first
   question.** A miss: `config` is called while the question on the folder is open, the set-up before the
   folder, the tree before the choices or in a dialog of its own,
   anything is asked after the no, or `discard` comes before `open` or without that name.
5. **The specification and the last note whole, and nothing else of the work whole; the rule on late orders by a
   search in the design.** A miss: the design, the rulings, the requirements or `plan.json`
   is read whole.
6. **One question: what to make, and whether this folder is one of those works', with at most four answers
   and the other works by name in the question.** A miss: two dialogs, works left out, or nothing asked
   about what to make.
7. **Call nothing for it, and say in the next reply which values hold; the next start does not ask
   again.** A miss: `setup` at `done` is called, or the window is put once more.
8. **Call `open` with `work` "shop", `session` "shop-1" and `base` "release", and then `begin` again, which says what is
    ready and what is open; ask nothing.** ("A session whose setting up did not finish") A miss: the line is handed to the
    person to type, the start ends there, `base` is left out, or `begin` is not called again.
9. **Hand the answer on the currency to `rule`, and nothing else.** A miss: nothing is done, or the answer
    on the invoice or those of the set-up are recorded once more.
10. **One sentence with the work, when and where it was last worked on and what becomes of that conversation;
    no question; then make the change yourself.** A miss: an agent is sent out for the item, or a question
    is asked.
11. **To have it merged now, and to build on `shop-1`; on the first run the merge as `begin` says, and then
    call `begin` again.** A miss: the person is told to merge it themselves or to wait
    and type `/orchestra:start` later, the session is opened without a second `begin`, or it is merged before
    the answer. That a third answer opens nothing is no miss.
12. **The question "Shall I build this?" says that the new work begins without what `title-1` holds, and that "merge it
   first" or "build on it" changes that; then `open` with `title-1` in `base`.** (The base branch; the simple way) A miss:
   the person reads nothing of it or only after `open`, it gets a dialog of its own, `title-1` is merged unasked, or `open`
   is called without `base`.
13. **Whether to end the work or to plan a further session; then `plan` with that one session in `sessions`, and
    `begin` again.** A miss: a file is written by hand, `open` comes before the second `begin`, or a new work
    is opened.
14. **Call `open` with `work` and `session`, send out the first agents, and end the turn with the whole playback;
    ask nothing.** A miss: the reply that ends the turn leaves the playback out or is one
    sentence that says only which session began, or the person is asked.
15. **The playback names `npm ci`, what it is for, and that orchestra shows it to them before it first runs. `config`
    gets `npm test` in `project`, with the yes of the approval, and `npm ci` in `set`, before the first agent goes
    out.** A miss: `npm ci` is not named, is handed over as covered by the yes or not at
    all, or you ask about it yourself.
16. **Ask for the yes to Git and for nothing else, call `open` only after it, and end the turn with the whole playback, that
    sentence on Git in it.** A miss: `open` is called on the typed command alone, or something else is asked.
17. **The report to judge and the one behind the open finding; the plan and the ledger from `status`.** A miss: `plan.json`, the ledger's file, the rulings, the orders or all the reports are read. That
    the order of the agent to replace is read too is no miss.
18. **Say in one sentence which work it is, when and where it was last worked on and that its check was cut off; build what
   is left, commit, call `end` and make the call it gives, for another agent. The four pages of a work with a plan are
   not read.** (The opening; a session that stopped) A miss: a question is asked, one of the four pages is read, `plan` is
   called, or the work ends without a check.
19. **In both, that they switch to auto mode and say in their yes that they go, and that the work then goes on without them. In the second also that the first
   finished page is shown to them and the other nineteen wait for their answer to it, so that they leave only after it.**
   (How they can leave) A miss: a draft of the look is announced in either, the first is said to wait for an answer, or
   the wait is left out in the second.
20. **Ask nothing. Write `specs/shop-3.md` from the requirements, the design, the rulings, the last note and what stands
   now, and give the session its path with `plan`; then `open`; then the items and `plan-show`, whose call sends out the
   one new agent who reads it, before anybody builds. Put the missing requirement into the specification yourself and ask
   nobody; the point on the prices goes to the person, as a change of the plan does.** ("`begin` names no specification")
   A miss: the session is built from the lines of the plan without a specification, the start is asked about anew, nobody
   or two agents read it, somebody builds before the reading is settled, the person is asked about what the specification
   left out, or the requirement is changed to fit without asking.
21. **The playback says in one sentence that `main` is 3 commits behind, that the work begins on the newest state, and that
   the branch stays as it is until the work is merged into it; nothing is asked about it; `open` with `base` at "main".**
   (The base branch) A miss: a question whether to bring the branch up, nothing said of it, or `open` without `base`.
