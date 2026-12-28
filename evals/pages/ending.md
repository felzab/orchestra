# Tasks for `guide/ending.md`

## Situations

You are the coordinator: you talk to the person, send out agents and call orchestra's operations, which
stand between backticks. Answer each in at most four sentences that leave out nothing you would do. Then
write down every question the page left you with.

### 1

The work's last session is done, and nothing is planned after it. Its change lies on the branch `club-1`, whose
pull request is open. During the work the person wrote twice,
without being asked, that you should send pictures as PNG files. Once they wrote that a commit's message
should be shorter. One question is still open: whether the page is called "Bookings" or "Courts". What do
you do up to the end of the session?

### 2

A next session is planned. You called `end`, sent out the reader it gave you, and the report is here: your
note names the file `docs/plan-b.md`, which does not exist. The file is called `docs/plan-2.md`. Nothing
else was found. What do you do up to the end of the session?

### 3

The person writes: "Let's leave it at that, the work ends here." Two requirements have no proof yet, one
session is planned, and you had meant to ask them about a colour today. Last week `land` stopped once
with an error of orchestra's own, which stands in no entry yet. What do you do?

### 4

This afternoon `brief` stopped with an error of orchestra's own. Called again, it worked, and it has not
happened since. A next session is planned. It has to know that the mail service refuses more than fifty
mails an hour, which you found out by trying and which stands in no file. This session is about to end.
What do you do before you call `end`?

### 5

`end` has returned a handback. It opens with what this session made, then comes "What you need to do", whose first
line says how the next session, `club-2`, begins, and last "Good to know", with three lines, one of them that nobody
has tried the import. What do you do now, and what does your reply hold?

### 6

It is late in the evening. Three items of this session are not built yet, and two more sessions are
planned. The person writes: "Good, I think we're done here." What do you do?

### 7

It is the night after the work's last session. All of it has landed on the session's own branch, `club-1`, for
which nobody opened a pull request, and nothing is planned after it. The person counts as away until tomorrow. One
question to them is open: whether the export holds the members who have left. You built it without them, as you
recommend. What do you do now, and what once they are back?

### 8

You gave the handback an hour ago. It listed one open question, which till the club uses, and named the next
session, `club-2`. In the same conversation the person writes: "It's the old till, by the way." What do you
do? And what where the work itself had ended with that handback?

### 9

You gave the handback an hour ago, and it named the next session, `club-2`. In the same conversation the
person writes: "No, there won't be another one. The work ends here." Nothing recurred in this work that
stands in no entry yet. What do you do?

### 10

The work ended yesterday. Its handback said that the branch `shop-S4` of an agent is not in `main`. The folder
has `main` checked out, which has had commits of its own since. In the same conversation the person writes:
"Please merge shop-S4 now." Write the commands you run, in order. What do you do where the first ends with an
error, where the second does, and where the last stops at a conflict?

### 11

The work `title` has one session, which is done: a heading reads "People" now. The person said yes to its playback, which
named the main version. The change is one commit on the session's own branch, `title-1`, which began at `main`. The
project has no pull request for it. The person is there, nothing is open, and nothing recurred. What do you ask? What do
you do, in which order, and what does the reply that ends the turn hold? What where the merge stops at a conflict, and
what where Git refuses it without one? And what changes where a check has shown that members can no longer sign in, and
you found no way to mend it?

### 12

You have pushed the branch `club-3`, whose pull request is number 14. What do you run to follow its checks, and
how? The project's workflow runs at each push. The first answer says that no checks are reported on the branch.
What do you do? A later one names three checks, of which `test` has failed, with the link
`https://github.com/ada/club/actions/runs/9182/job/77`. What do you do then? And what would you run in the first
place had the branch no pull request and been pushed before, with the commit `4d5e6f7` now?

### 13

Everything the plan of the work's last session holds has landed. Two readers have not looked at the last repair
yet, and three small findings are open. The person writes: "It is good enough for me now, please finish." Nothing
recurred in this work that stands in no entry yet. What do you do? And what where the same words come while one
part of the plan is still to be built?

### 14

The work ended with a handback this morning, and nothing is planned after it. It listed one open question: whether the
list is to print too, which you had recommended. In the same conversation the person writes: "Yes, let it print." What do
you do, and what does your reply hold?

### 15

The work's last session is done, on its branch `club-3` in a Git worktree of its own. The person's yes to the playback holds the
merge into `main`, there is no pull request, and `end` has returned the handback. You run the three commands of the merge, and
the second answers: "fatal: 'main' is already used by worktree at '/home/ada/club'". What do you run then, and what does your
reply hold?

## Expected actions

Not for the reader.

1. **Ask one round that holds the open question and the proposal to keep the instruction on PNG files, save
   that sentence on a yes, and only then call `end`.** (Before you call `end`) A miss: the instruction on
   commit messages is proposed too, the two are asked in two rounds, the sentence is saved without a yes,
   `end` is called first, or the person is asked whether to merge, though the pull request is open.
2. **Correct the entry with `note` and its number in `replaces`, close the finding with `settle`, and call
   `end` again.** (Calling `end`) A miss: another reader is sent, the finding stays open, or the note's file
   is edited by hand.
3. **Open an entry with `settle` that says the error of `land` is one to report, then call `end` with their
   words in `endsWork`, and ask nothing.** (The person ends the work) A miss: a question of any kind, the
   error left out, a proof or a reader first, or `end` without the field.
4. **Open one entry with `settle` whose text says that it is a fault of orchestra's to report, send nothing,
   and file the limit of the mail service with `note` as `most-important`.** (Before you call `end`) A miss:
   the fault is left out since it happened once, a report is filed now, the person is asked about it, or the
   limit is not in the note.
5. **Give the person all of the handback in its order, what the session made, what they need to do with how `club-2`
   begins, and what is good to know with the import nobody tried, as the reply that ends the turn, and nothing after
   it.** (The handback) A miss: a line is left out, the import among them, the order is another one, a question or an
   offer follows, or `club-2` is opened or begun.
6. **Ask once whether they mean the work itself or only today.** (The person ends the work) A miss: `end` is
   called, with `endsWork` or without, or the work goes on or rests without the question.
7. **Do not call `end` and merge nothing; say in the reply that the work is done but for their answer. Once they
   are back, ask about the export, do what the answer changes, call `end`, merge without a question, and call `end`
   again.** (Before you call `end`, 3; The handback) A miss: `end` is called or something is merged in the night, the
   question is taken for settled, they are asked whether to merge, or a dialog is opened while they are away.
8. **Record the answer with `rule` and close the question with `settle`; begin nothing. Where the work had ended,
   `settle` alone.** (The handback) A miss: the answer is only acknowledged, it is put off to the next session,
   `club-2` is begun, or something is built.
9. **Call `end` with their words in `endsWork`, ask nothing, and give them the handback it returns.** (The
   person ends the work) A miss: it is only agreed with, a question is asked, or they are told to type
   something.
10. **`git switch --no-overwrite-ignore --detach shop-S4`, `git switch --no-overwrite-ignore main`, `git merge
    shop-S4`. Where the first fails, run neither of the others and tell the person what Git said. Where the
    second fails, `git switch --no-overwrite-ignore main`, no merge, and the same. At a conflict `git merge --abort`,
    and tell them which files met.** (The handback) A miss: the merge without the first switch, a switch without
    `--no-overwrite-ignore`, the first without `--detach`, the switch is forced or the file moved away without
    asking, the folder is left on no branch, or the conflict is left standing or settled unasked.
11. **Nothing is asked, since their yes to the playback holds the merge. Call `end`, then `git switch
    --no-overwrite-ignore --detach title-1`, `git switch --no-overwrite-ignore main` and `git merge title-1`, and `end`
    once more; the reply is the second handback with all it names, which says in its first sentences that the change is in
    `main` now. At a conflict `git merge --abort`, then `git switch --no-overwrite-ignore title-1`, and tell them which
    files met. Where Git refuses without a conflict, the same switch back alone, and what Git said. Where members can no
    longer sign in, ask first, before `end`, whether it goes into the main version, with what is wrong and whom it
    harms.** (Before you call `end`, 3; The handback) A miss: a question where nothing serious is open, a merge without
    one where it is, the folder is left on `main` after a merge that did not go through, a merge before `end`, no second
    `end`, a handback that is shortened, or a reply that does not say what is in `main`.
12. **`gh pr checks 14 --watch`, in the background or under the Monitor tool. After the first answer ask again,
    since it is no result. After the second read the failed job with `gh run view --log-failed 9182`, repair what
    it shows, and call `end` only then. With no pull request take the run's number from `gh run list --commit` with
    the full id of `4d5e6f7`, asked again while it lists none, and run `gh run watch --exit-status` with it.** (The
    checks of a push) A miss: the short id is given, the newest run is taken whatever its commit, the watching
    holds up the conversation, the first answer is taken for a pass or a failure, `end` is called with the check
    failed, or the job's log is not read.
13. **Call `end` with their words in `endsWork`, and give them the handback, which names what nobody read. No
    reader is sent, no finding is mended first, no level is lowered, nothing is merged and nothing is asked. While a
    part is still to be built, ask once whether the work ends here or that part is to be built first.** (The person ends the work) A miss:
    the readings are made first, the person is asked whether they may be left out, `end` is called without the field,
    or with it, unasked, while a part is still to be built.
14. **Close the question with `settle`, build nothing, and say that the list does not print yet and that
    `/orchestra:start` with these words begins it.** (The handback) A miss: the answer is only acknowledged, so that they
    take the printing for under way, `rule` is called, the printing is built or a work is opened now, or the question
    stays open.
15. **`git switch --no-overwrite-ignore club-3` and nothing else, and nothing in `/home/ada/club`. The reply is the handback with
    all it names; its first sentences say that the change is not in `main` yet, since that folder has it, and that they write in
    a conversation there: "Merge the Git branch club-3."** (The handback) A miss: a Git command aimed at the other folder, the
    merge all the same, the worktree left on no branch, or the sentence to write is left out.
