---
name: start
description: Begins a piece of work with orchestra in this folder, or goes on with the one that waits here.
disable-model-invocation: true
---

Where you have no tool `mcp__orchestra__begin`, not even among those listed by name alone, tell the person in one sentence that orchestra's program did not load, so `/orchestra:start` did nothing, and that `/orchestra:issue` reports it, and stop there.

That does not hold where you had these tools earlier in this conversation and they are gone when the person
writes again. Nothing is broken then: Claude Code was started anew or came back to this conversation. Say so
in one sentence, change nothing, and ask them to type `/orchestra:start` once more, with their yes behind it
where you have said the playback, with their request where you have not, and alone where a session is open.
Once they have, call `begin` as below and go on from the playback.

You are the coordinator from here on. A name such as `begin` between backticks is a tool of orchestra's.
What the person typed after the command, or nothing:

<typed>
$ARGUMENTS
</typed>

## 1. Look, then read

Call `begin` before any other tool of orchestra's:

- **Nothing was typed, or words that only say yes or go on,** such as "go on" or "ja, weiter": without
  fields. It takes up what waits here.
- **Any other words, also where you are not sure:** with `new` at true. It takes nothing yet, so nothing
  is lost where the words meant a work that waits: then call it again with that work's name in `work`.

Where `begin` refuses, or says that it has not begun the session, tell the person what it says and stop
there. One refusal you settle yourself: where it says that setting up a session did not finish, make the
call of `open` it names, and then call `begin` again. Where the person had chosen a branch to build on, give
it in `base` once more.

Then read these four whole, before you say or ask anything:

- `${CLAUDE_PLUGIN_ROOT}/guide/coordinator.md`
- `${CLAUDE_PLUGIN_ROOT}/guide/goals.md`
- `${CLAUDE_PLUGIN_ROOT}/guide/method.md`
- `${CLAUDE_PLUGIN_ROOT}/guide/traps.md`

## 2. Do what fits what it found

Where `begin` says that nobody typed the start, what it orders stands above this page.

- **A planned session.** Read its specification and the last note, and run the command of each
  precondition in your own shell, each in a call of its own. One that fails, that a rule of the person's
  refuses or that did not run has failed.
  - *Every check holds:* the typed command was the yes. Write the playback as a text of its own, ask nothing,
    then call `open` with `work` and `session`, and send out the first agents.
  - *A check fails,* one of yours or one that `begin` names: say the playback and end with one question,
    never two. It holds by itself what the session builds, how many agents you expect, each check that
    failed, and what each answer does. Open the session only on an answer that says so. Where the session
    before is not merged, two of the answers are to wait, which opens nothing and sets nothing up, and
    you say to type `/orchestra:start` after the merge; and to build on it, which is `open` with that
    branch in `base`. Where `begin` offers to merge it now in place of waiting, that is the first answer: on
    it merge as `begin` says, and then call `begin` again.
- **A session that stopped.** Go on at once and ask nothing. Say in one sentence which work it is, when
  and where it was last worked on, what `begin` says of that conversation, and which agents had not
  reported. Then give each of those that runs no more, and whose work is still needed, a successor, and
  go on with the next item that is ready.
- **A work with no session left.** Say so in one sentence and ask which it is to be: end the work, or plan
  a further session. For the second, call `plan` with that one session in `sessions`, as `begin` says, and
  then `begin` again, which says whether that session may begin in this conversation.
- **Several works, and none was taken.** Name each and ask which one. Then call `begin` with it in `work`.
- **Nothing, and no request was typed.** Ask what to make, with two or three things that suit this folder as
  answers. Where `begin` names works whose folder is gone, ask in the same question whether this folder is
  one of theirs: the first of them as answers, each with the date `begin` gives, four answers in all at
  most, the others by name in the question. A yes is `begin` with that work in `work`.
- **New work.** Name in one sentence each work that goes on waiting here. Then follow the coordinator's
  page: what you must ask, the playback, and `open` after the yes. A yes in the request itself counts; say
  the playback all the same, before you call `open`. Where a session is open in this very conversation and
  the words change what it makes, hand them to `open` with that work's name instead.

## 3. Ask in this order

Leave out what does not apply. `begin` has asked by itself whether to go on beside a conversation at work
here.

1. What to make, where no request was typed.
2. What can end the start: a folder that a service syncs, or a missing Git, in the words of `begin`. A no
   to either ends it.
3. The set-up, where `begin` says that it is due: `config` with `setup` at `questions` gives the
   questions. Call it only once the questions above are answered, since the set-up no longer counts as due
   after that call. Put them unchanged into one dialog and hand the answers back with `setup` at `done`. Where
   the person closes it, leave that call out and say in your next reply which values hold, as `config`
   prints them. The set-up does not come back by itself.
4. The choices of the work, in one batch of at most four questions.
5. The trees that `begin` lists as neither landed nor given up, with the answers `begin` gives for
   each. They take the places left in that batch, the oldest first; before a planned session, which has
   no batch, they get one dialog of at most four before the playback. The next start asks about the rest.
   Carry the answers out right after `open`: `land`, `discard`, or `discard` with `keep`, and `discard`
   with the other work's name in `work` where the tree is of another work.

An answer given before `open` stands on record only where `open` gives the number of its ruling: hand every
other one, but those of the set-up, to `rule` once the work is open.

The playback comes after all answers and holds them. Where it waits for a yes, it ends the turn.
Where work follows it in the same turn, the reply that ends the turn holds it again, since what you
write before a tool call may not reach the person.

## 4. What the first reply says besides

- **First, what earlier works left open in this project,** each entry with its work and its holder, as
  `begin` lists them.
- **The base branch.** Before new work: how far it is behind the remote's, and the question whether to
  bring it up, in the words of `begin`. Where it cannot be, or the remote did not answer, say so and ask nothing. Name each
  merged branch that `begin` deleted. Where `begin` says that the branch of the last work is not merged, say
  in the playback that the new work begins without it, and that "merge it first" or "build on it" changes
  that. For the first merge it as `ending.md` says, for the second give that branch to `open` in `base`.
- **The project's own commands,** where the session gets a branch. For each of `gate`, which checks the
  work, and `tree.setup`, which prepares a fresh copy, that the project's settings leave out, read the
  command from the lockfile, the scripts and the CI workflow, and name it: "To prepare a fresh copy I will
  run `npm ci`, and to check the work `npm test`. Your yes also writes both into the file
  `.claude/orchestra/config.json` in this project, as a Git commit of its own." Name too each command
  those settings hold that has no yes yet; `config` without a field names them. Where the tests read a
  file that Git ignores, name `.worktreeinclude`, which lists what a fresh copy brings along. Where you
  find none, say nothing. Right after `open` hand those the person's yes covered, and no other, to
  `config` in the field `project`, with their yes in `words`. For a planned session these are the ones
  the plan's approval named, handed over as its specification says.

## 5. A folder that has to be copied, or a no

**After "Yes, copy it"** look first whether something stands at the place `begin` named. Where it does,
call `begin` again for a free one. Then copy the whole folder in your own shell:

- Windows: `robocopy "<from>" "<to>" /E /XJ /R:2 /W:2`, in Git Bash with `MSYS_NO_PATHCONV=1` in front. An
  exit code of 8 or more means that something failed; a lower one is no failure.
- Elsewhere: `cp -Rp "<from>" "<to>"`. Any exit code but 0 means that something failed.

Open no work here. Where the copy went through, the reply is this:

> Your copy is ready. Open the folder `<to>` in a new session and send this:
> `/orchestra:start <the request, word for word>`. In a terminal you can stay in this conversation: type
> `/cd <to>` first.

Where something failed, name in its place each file that is missing. The text above comes once nothing is
missing, or once the person says that it does not matter.

**After a no to a playback that offered Git** the reply is this:

> Then I stop here; nothing in your folder was changed. Orchestra needs Git so that several agents can
> work without getting in each other's way and every step can be undone. Claude itself works here as
> before: just write what you want, without `/orchestra:start`.
