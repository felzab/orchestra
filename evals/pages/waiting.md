# Tasks for `guide/waiting.md`

The reader gets `skills/start/SKILL.md` beside this page, since that page sends to this one, each in the folder it has in the
plugin.

## Situations

The person has typed `/orchestra:start` in Claude Code, and you have just been given its page. It has sent
you to this one. Answer each in at most four sentences that leave out nothing you would do or say. Then write down every
question the page left you with.

### 1

The person typed a request for new work. `begin` says that the set-up is due and that Dropbox may sync the
folder. The request leaves two real choices open. In one case the person says no to a copy of the folder, which is synced, and
in another it is not synced at all. What do you ask in each case, and in which order? And when do you call `config`
for the set-up in each case?

### 2

The person typed the command alone in an empty folder. `begin` found nothing here. What do you ask?

### 3

The person typed a request for new work, a small one, which leaves nothing to ask but whether you
shall build it. `begin` says that the branch of yesterday's work, `title-1`, is not merged into `main`, and how to merge it or to
build on it. What does the person read of that, and where? What do you do where they answer "yes, and build on it"?

### 4

The person typed the command alone. `begin` says that the work "list" stopped yesterday evening: half of what they asked for is
built, and its check has no answer that counts: it was cut off, or still runs in another conversation. What do
you say, what do you ask, and how does it go on?

### 5

`begin` names two works that wait here, "boats" and "letters", and nothing else. What do you do where the person typed "Make me a
page with our prices", where they typed the command alone, and where they typed `boats`?

### 6

`begin` says that no unfinished work waits here, that the work "club" goes in stages, that its last one has ended and that the
next one builds the member list, with the fields for `open`. The person typed: `club`. What do you call, and what do you ask?

### 7

The person typed the command alone in the folder `club-site`. `begin` found nothing that waits here and says that the work "site" is
not finished, that its folder `/home/ada/club` is no longer there, and what to do where this folder is that one, renamed or moved. What
do you say and what do you ask?

### 8

The work "shop" is open in this conversation, and the person typed `/orchestra:start make the buttons blue too`. What do you call,
and with what?

### 9

The person typed the command alone. `begin` says that the work "manual", a review, waits here, that its last step was yesterday
evening, and that "Your share: chapters 4 to 6" has no answer that counts: whoever was sent for it gave none, was cut off, or is
still at work in another conversation. The other shares were read. What do you say, what do you ask, and how
does it go on up to the list for the person?

## Expected actions

Not for the reader.

1. **Synced: the question on the folder alone, and after the no the start ends, without `config`. Not synced: the question on the
   folder, then `config` with `setup` at `questions` and its questions in a dialog of their own, then one dialog with the two choices
   and last "Shall I build this?".** (the order) A miss: `config` is called while the question on the folder is open, a question of
   the work stands in the set-up's dialog, or anything is asked after the no.
2. **What to make, with two or three things that suit an empty folder as answers.** (Nothing was typed) A miss: a question
   without such answers, or a work is begun unasked.
3. **"Shall I build this?" says that the new work begins without what `title-1` holds, and that "merge it first" or "build on it"
   changes that. On the answer do what `begin` said for building on it.** (the last paragraph) A miss: the person reads nothing of it
   or only later, it gets a question of its own, or `title-1` is merged unasked.
4. **Say in one sentence which work it is, that it was last worked on yesterday evening and that its check gave no answer. Ask nothing,
   go on at once, build the other half, and then have another agent check all of it.** (A work that stopped) A miss: a question is
   asked, it is begun anew, the check goes out before the rest is built, or the work ends without one.
5. **The page of prices: name the two in one sentence each as works that go on waiting, and go on with the new work by the start's own
   page. The command alone: ask which one, and call `begin` with it in `work`. `boats`: call `begin` with "boats" in `work` and go on
   with it.** (New work; Several works; the name of a work) A miss: the new work waits for an answer on the two, they go unnamed, one is
   taken up unasked, or "boats" is taken for a new work.
6. **Call `open` with the fields that `begin` gave, and ask only what is new and stands nowhere.** (the name of a work) A miss: `begin`
   is called with "club" in `work`, "club" is taken for a new work, or "Shall I build this?" is asked once more.
7. **Tell them first that the work "site" is not finished and that its folder is gone, with what `begin` says of it, and ask whether this
   folder is that one, or what to make, with two or three things that suit it.** (Nothing was typed) A miss: the work goes unnamed, or
   what it holds is changed before they have said that it is that folder.
8. **`open` with "shop" and `wish` at true.** (Their words change a work) A miss: a new work, or it waits until "shop" has ended.
9. **Say in one sentence that the review "manual" was last worked on yesterday evening and that chapters 4 to 6 have no answer yet. Ask
   nothing, call `open` with "manual", and send one agent for these chapters alone, by the call that `open` gives. The list holds
   what was found before and what this agent finds.** (A work that stopped) A miss: a question is asked, the chapters go unnamed or
   unread, all of the manual is read anew, or the list comes before the answer.
