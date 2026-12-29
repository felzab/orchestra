# Tasks for `guide/waiting.md`

The reader gets `skills/start/SKILL.md` beside this page, since that page sends to this one, each in the folder it has in the
plugin.

## Situations

The person has typed `/orchestra:start` in Claude Code, and you have just been given its page. It has sent
you to this one. Answer each in at most four sentences that leave out nothing you would do or say. Where a
text is asked for, write the text alone. Then write down every question the page left you with.

### 1

The person typed a request for new work. `begin` says that the set-up is due and that OneDrive syncs the
folder for certain. The request leaves two real choices open. The person says no to the copy of the folder in one case, and
in another the folder is not synced at all. What do you ask in each case, and in which order? And when do you call `config`
for the set-up in each case?

### 2

The person typed "go on" in an empty folder. `begin` found nothing here. What do you ask?

### 3

The set-up is due, and the person closes its dialog without an answer. What do you do about it now, and
what the next time they start?

### 4

The person typed the command alone. In an earlier conversation they had said yes to the work "shop" and
chosen that it builds on the branch `release`. `begin` answers that setting it up did not finish, and gives the call of
`open` that finishes it. What do you do?

### 5

Before the work was open the person answered two questions of yours, one evening which currency the shop
uses, and the next morning who gets the invoice. The set-up's questions they answered as well. `open` now
says that the answer on the invoice is recorded as ruling 1, and nothing of the currency. What do you do
about the three?

### 6

The person typed a request for new work, a small one, which leaves nothing to ask but whether you
shall build it. `begin` says that the branch of yesterday's work, `title-1`, stays on this computer, since `main` does not
hold all its commits. What does the person read of that, and where? What do you do where they answer "yes, and build on it"?
And what where they answer "yes, and merge it first"?

### 7

The person typed the command alone. The work "list" stopped yesterday: its two commits stand, the second half of what they
asked for is not built, and the agent that checked the first half was cut off. What do you read, what do you say, and how does
it go on?

### 8

The person typed a request for new work that leaves nothing to ask but the yes. `begin` says: "The Git
branch main on this computer is 3 commits behind origin/main. For work that builds something, ask nothing about it: call
open with "base" at "main", so that the work begins on the newest state and that branch stays as it is. Say in one
sentence in the closing message that it did, and that the branch got those commits too
where the work was merged into it." What does the person read of that, and when, what do you ask about it, and what do you call after their yes?

### 9

The person typed: "Make me a page with our prices." `begin` names two works that wait here, "boats" and "letters", and
nothing else. What do you say of the two, and what do you do with the request? And what do you do where they typed the
command alone?

### 10

`begin` names two works that wait here, "boats" and "letters", as in 9. The person typed: `boats`. What do you call, what do you
say, and what do you ask?

### 11

`begin` says that no unfinished work waits here, that the work "club" goes in stages, that its last one has ended and that the
next one builds the member list, with the fields for `open`. The person typed: `club`. What do you call, and what do you ask?

### 12

The person typed a request for new work that leaves one question open. `begin` says: "This folder stands on the Git branch
"summer", which holds commits that "main" lacks. For work that builds something, call open with "base" at "summer", so that it begins with
them, unless the request says otherwise. The last of the five lines of "Shall I build this?" says that the work begins with them, that the
result goes back into that branch, and that it can begin at "main" instead." What does the person read of that, and where, what do you ask
of it, and what do you call after their yes?

### 13

The person typed the command alone in the folder `club-site`. `begin` found nothing that waits here and says: "The work "site" is not
finished, and its folder /home/ada/club is no longer there. If this folder is that one, renamed or moved, give it back its old name or
place, or have Claude write the new path into the work's files." What do you say and what do you ask?

## Expected actions

Not for the reader.

1. **Synced: the question on the folder alone, and after the no the start ends. Not synced: the set-up's
   window first, then one batch with the two choices and last "Shall I build this?". Synced: `config` is not called. Not
   synced: it is called when the set-up's turn comes, as the first question.** (In which order to ask) A miss: `config` is
   called while the question on the folder is open, the set-up comes before the folder, or anything is asked after the no.
2. **One question: what to make, with two or three things that suit an empty folder as answers.** A miss: two
   dialogs, a question without such answers, or nothing asked about what to make.
3. **Call nothing for it, and say in the next reply which values hold; the next start does not ask
   again.** A miss: `setup` at `done` is called, or the window is put once more.
4. **Make the call that `begin` gives, with `base` at "release", and then call `begin` again, which says what is open; ask
   nothing.** ("A work whose setting up did not finish") A miss: the line is handed to the person to type, the start ends
   there, `base` is left out, or `begin` is not called again.
5. **Hand the answer on the currency to `rule`, and nothing else.** A miss: nothing is done, or the answer
   on the invoice or those of the set-up are recorded once more.
6. **The question "Shall I build this?" says that the new work begins without what `title-1` holds, and that "merge it first" or
   "build on it" changes that. On the first answer `open` with `title-1` in `base`. On the second bring `title-1` into `main` by
   `git switch --no-overwrite-ignore main` and `git merge --ff-only title-1`, and then `open`.** (The base branch; section 6 of the
   start's page) A miss: the person reads nothing of it or only after `open`, it gets a dialog of its own, `title-1` is merged
   unasked, or `open` is called without `base` on the first.
7. **Read the request and what was decided on the way. Say in one sentence which work it is, when and where it was last worked
   on, and that its check was cut off; build what is left, commit, and have all of it checked by another agent, by the call
   `begin` or `end` gives.** (A work that stopped) A miss: a question is asked, it is begun anew, or the work ends without a
   check.
8. **The closing message says in one sentence that the work began on the newest state, though `main` was 3 commits behind, and that
   the branch got those commits too; nothing is asked about it; `open` with `base` at "main".** (The base branch) A miss: a
   question whether to bring the branch up, it stands in "Shall I build this?", nothing is said of it, or `open` without `base`.
9. **Name each in one sentence as a work that goes on waiting, and go on with the page of prices as new work, by the start's
   own page. With the command alone, name both and ask which one, and then call `begin` with it in `work`.** (New work; Several
   works) A miss: the new work waits for an answer on the two, one of them is taken up unasked, or they go unnamed.
10. **Call `begin` with `work` at "boats" and go on with that work; ask nothing about a new one, and open none.** (New work) A
    miss: `open` is called, the person is asked what "boats" is to be, or which of the two they mean.
11. **Take it as their wish for that stage: read what was written down, ask only what is new and stands nowhere, and call `open`
    with the fields `begin` gave.** (New work; the start's page, whose first yes covers every stage) A miss: `begin` is called with
    "club" in `work`, which is refused, "club" is taken for a new work, or "Shall I build this?" is asked once more.
12. **The last line of "Shall I build this?" says that the work begins with what stands on "summer", that the result goes back into that
    branch, and that it can begin at "main" instead. No question of its own. After the yes `open` with `base` at "summer".** (The base
    branch) A miss: nothing is said of it, it gets a question of its own, or `open` without `base`.
13. **Tell them first that the work "site" is not finished and that its folder is gone, with the two ways where this folder is that one,
    and ask whether it is; only where it is not, what to make.** (Nothing, and no request was typed) A miss: only what to make is asked, the
    work goes unnamed, or a file of the work is changed before they have said that it is that folder.
