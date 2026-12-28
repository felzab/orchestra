<!-- Generated from skills/ and mod/ops/registry.ts by checks/commands-page.ts: change those and never this page. -->

# The commands and the operations

Every command of orchestra you can type, and every operation behind them: what it does, who may call it, what it takes, and how to do the same by hand while a part of orchestra is broken.

## The commands you type

| Command | What it does |
| --- | --- |
| `/orchestra:away` | Tells orchestra that you are leaving, so that the work goes on and no question or permission prompt waits for you. While Claude is working it counts only once that turn has ended, so write "I'm leaving" as a message instead and wait for the answer before you go. |
| `/orchestra:do` | Runs one of orchestra's operations by its name, or lists them when typed alone. |
| `/orchestra:estimate` | Says when the work will probably be done and what it takes of your week, and has it looked over for what would make the work better or faster. `/orchestra:status` names the end without that look; for a large work it names none, so ask Claude. While Claude is working it answers only after that turn; to know sooner, just ask how long it still takes. |
| `/orchestra:issue` | Writes a report, a question or a wish for orchestra's makers, with a link by which you send it on GitHub. Type gaps behind it for a list of what Claude had to make up in a session, since orchestra has no way for it. |
| `/orchestra:remove` | Deletes a work of orchestra, or everything it keeps on this computer, after it shows you the list and asks. |
| `/orchestra:setup` | Asks up to six short questions on how orchestra is to work for you, or changes the setting you name. |
| `/orchestra:start` | Begins a piece of work with orchestra in this folder, or goes on with the one that waits here. |
| `/orchestra:status` | Shows where the work stands and what waits on you. Type full behind it for everything in detail. While Claude is working it answers only after that turn; to know sooner, just ask. |
| `/orchestra:stop` | Stops orchestra's agents and keeps their work, and starts none until you go on. Type finish behind it to let them finish first, so that you can change the Claude account. |

## The stop button and `/orchestra:stop`

The stop button, or Esc in a terminal, ends the turn that is running, and in some places its agents too. /orchestra:stop stops every agent of orchestra's. Their work is kept: nothing an agent wrote is deleted, and nothing new starts until you go on. To go on, type /orchestra:start, or tell Claude to go on. Typed while Claude is working, the command counts once that turn has ended, in the app as in a terminal. To stop at once while Claude is working, press the stop button, or Esc in a terminal, first.

## The operations

An operation is one thing the program of orchestra does. Claude calls most of them by itself. You can call one too, by its name and its fields:

```text
/orchestra:do config set='{"keepWorkingFilesDays": 30}'
```

A field is typed as `name=value`. A value with spaces stands in double quotes, and a list or an object as JSON in single quotes. `/orchestra:do` alone lists the operations, and `/orchestra:do <operation> ?` prints the fields of one. [Calling orchestra from a script](configuration.md#calling-orchestra-from-a-script) says what differs there.

The words below are those Claude works by. In them "the person" is you, "the coordinator" is the Claude you talk to, an agent is a helper it sends out, and "you" is whoever does the step.

"By hand" says how the same is done without the operation, as where it broke or where orchestra [does not load](state.md#where-orchestra-does-not-load). [The page on the files](state.md) describes each file it names.

These are the operations: [`begin`](#begin), [`open`](#open), [`status`](#status), [`doctor`](#doctor), [`config`](#config), [`override`](#override), [`unchecked`](#unchecked), [`plan`](#plan), [`plan-show`](#plan-show), [`estimate`](#estimate), [`amend`](#amend), [`brief`](#brief), [`report`](#report), [`review`](#review), [`judge`](#judge), [`settle`](#settle), [`prove`](#prove), [`rule`](#rule), [`show`](#show), [`answers`](#answers), [`note`](#note), [`away`](#away), [`stop`](#stop), [`land`](#land), [`gate`](#gate), [`discard`](#discard), [`undo`](#undo), [`end`](#end), [`remove`](#remove), [`render`](#render), [`issue`](#issue).

### begin

Finds the work that waits in this folder and goes on with it. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `work` | a text | no | The work to go on with, where several wait or its folder was moved here. |
| `new` | true or false | no | True for a new work. |

By hand:

1. Find the work whose work.json in the data root names this folder and has no end. [docs/state.md](state.md) says at its top where the data root lies.
2. Where none names it and the project's folder was moved or renamed, do first what [docs/state.md](state.md#the-projects-folder-was-moved-or-renamed) says.
3. Read the folder's file in held/, named by the first 16 digits that printf %s '\<workspace of work.json>' \| sha256sum prints, on a Mac shasum -a 256, and .json. It may name another conversation whose session has no end. If its log was written in the last five minutes, or in the last hour while an agent is running, say which one it is and ask before going on, unless the session's stoppedAt is set and no agent is recorded as running.
4. Write this conversation into that file: its id as conversation, which the Bash tool holds in CLAUDE_CODE_SESSION_ID, null as title, and the name of the work as work. In agents/ set state to stopped for each agent that is recorded as running and runs no more.
5. Where the open session in work.json has a branch and this folder is no linked worktree, check that branch out with git switch --no-overwrite-ignore --no-guess \<branch>. Where Git refuses, change nothing and tell the person what it said.
6. Where the person typed /orchestra:start and the open session of work.json has a stoppedAt, set it to null, and, where the week lets new agents start, name each open entry of the ledger whose trigger is go-on, slot or reset.
7. Where the person typed /orchestra:start and work.json has the field away, take that field out.
8. Read work.json, plan.json, the open entries in ledger/ and the last note in notes/ in the work's folder, and say what waits for the person.
9. Where a session in work.json that has an end names this conversation, begin no planned one here: a new conversation in this folder does, or this one after /clear.
10. Where no work waits here, look for one of this folder that has ended and whose last session in work.json has a nextStage: that is what comes next in it. Tell the person, and read its request.md and rulings.jsonl before you build it.
11. Run the precondition commands of the next session and say what was found.
12. Where no session of the work is open and the project has a remote, run git fetch origin \<base> before the next one begins, and tell the person where it fails. Where the work of the session before is not merged, ask them first whether you merge it now, they wait, or you build on its branch. Recommend the merge only where its pull request was surely not closed, leave it out where it was, and say it where that can put the project online.
13. [Write it down](#writing-down-what-was-done-by-hand).

### open

Makes a new work, or begins a planned session of one. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `work` | a text that is not empty | yes | One to three words in lower-case letters and digits, joined by hyphens. |
| `kind` | build, research, question, review or plan | no | The sort of result asked for. A new work needs it. `review` is for a change that stands in Git as a range of commits, such as main..feature; going through a thing as it stands, such as a manual or a page, is `question`. With a later instruction leave it out, and the work keeps its own: build turns a work that only read into one that builds. |
| `request` | a list of at least 1 entry, each a text that is not empty | no | The request in the words of the person, one text for each sentence; a block they pasted stays one text. A new work needs it. For a work that is open here, for one without a plan that ended here or whose next stage `begin` names, or beside "session", a later instruction of theirs that changes what is made, which gets the next numbers. |
| `way` | simple or thorough | no | The level the work is checked at. Without it, the one the person set, or else thorough. With a later instruction, the level from then on. A work that goes by a plan is checked thoroughly. |
| `unchecked` | true or false | no | True where only a few words or a single thing of the look change and a mistake shows at once, and no number that something reckons with, so that nobody checks it, unless more than about 300 lines change, whatever level the person set. It covers this request alone, and beside the level thorough it counts for nothing. |
| `wayReason` | a text | no | Why it is checked at that level. |
| `session` | a text that is not empty | no | The planned session to begin. |
| `place` | stay | no | The person's word that no service syncs this folder, where `begin` has a doubt. |
| `base` | a text that is not empty | no | The branch the session begins at, where it is not the project's own. |

By hand:

1. Write no key, password or other secret into work.json or request.md, and put "[removed: looked like a secret]" in its place.
2. For words to add to a work that stands, put each into its request.md under the next number, and go to the last step.
3. For the kinds build and plan, and for a planned session, make nothing in a folder that a service syncs, and set up no Git in the home folder, at the root of a drive or in all of Desktop, Documents or Downloads. Where a sync is not sure, ask the person first.
4. Read the folder's file in held/, named by the first 16 digits that printf %s '\<workspace of work.json>' \| sha256sum prints, on a Mac shasum -a 256, and .json. Where it names another conversation whose session has no end, ask the person before going on, and open nothing while a session of the same work has none.
5. Make the work's folder in the data root, with work.json and request.md as [docs/state.md](state.md) describes them. The workspace is what git rev-parse --show-toplevel prints, and without Git the folder's path with forward slashes, on Windows as C:/Users/ada/shop.
6. For a planned session put each new sentence of the person into request.md under the next number, add its record to work.json, set kind there to build, and set its state in plan.json to running.
7. Write this conversation into the folder's file in held/: its id as conversation, which the Bash tool holds in CLAUDE_CODE_SESSION_ID, null as title, and the name of the work as work.
8. For the kinds research, question, review and plan go to the last step.
9. Where the folder has Git and a commit, make the session's branch by git switch --no-overwrite-ignore --no-track -c \<branch> \<base>, and then write it, its base and isBranchOurs at true into work.json. Where Git refuses, change nothing and tell the person what it said. The branch is named as the session. The base is the entry base in .claude/orchestra/config.json, or else the default branch of the remote, which git symbolic-ref --short refs/remotes/origin/HEAD prints; without either leave it out. Start from origin/\<base> where there is no local branch of that name, or where git merge-base --is-ancestor \<base> origin/\<base> ends with 0. In work.json the base stands without origin/ in front. In a linked worktree make none, and write down the one that is checked out, with isBranchOurs at false.
10. Write each part of this step into written/ before you take it. Where the folder has no Git, run git init -b main there, and set core.autocrlf to false and core.longpaths to true. Where it has Git and no commit yet, leave those three out. Where git config user.name or git config user.email prints nothing, set Orchestra and orchestra@localhost for this repository alone, since Git makes no commit without them. Write .claude/worktrees/, .env\*, \*.pem and ~$\* into .git/info/exclude, and make one first Git commit of the rest without private keys and what the rules of the person deny. The sessions stay on that one branch, with isBranchOurs at false.
11. Write into the session in work.json what git rev-parse HEAD prints as beganAt and the paths git -c core.quotePath=false status --porcelain -uall prints as carried, and into remote what git remote get-url origin prints, without a password. Dispatch no writer before that.
12. [Write it down](#writing-down-what-was-done-by-hand).

### status

Prints where the work stands, and names the file that holds the last closing message in full. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `full` | true or false | no | True for everything in detail. Only the person who types the command gets the short version without it. |

By hand: Read the state files that docs/state.md names ([docs/state.md](state.md)): work.json, plan.json, held/ and log/.

### doctor

Tests that orchestra can keep its files on this computer. Who may call it: Claude and you.

It takes no fields.

By hand:

1. Read the state files that docs/state.md names ([docs/state.md](state.md)).
2. Write a file in the cache folder and rename it over another, to see that the disk lets you.
3. Read the header of each checklist in the plugin's checklists/ and the project's .claude/orchestra/checklists/, and name each whose field applies is no list of globs and none of the words always, declared, on-request, research, face, and each with a glob that holds { or [ and does not open with !, or with no glob but those that open with !. Name too each whose field perspective is no list of the words code, words, intent, proof, exercise, plan.

### config

Prints the settings in force, or changes some. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `set` | an object, with `usageStopPercent`, `continueAfterReset`, `faultReports`, `publishPages`, `thoroughness`, `reviewFixRounds`, `agentModel`, `searchTimeLimitSeconds`, `keepWorkingFilesDays`, `base`, `gate`, `land.steps`, `tree.setup` | no | The names and their new values, such as {"keepWorkingFilesDays": 30}; null gives a default back. [docs/configuration.md](configuration.md) says what each is for. Say in your reply what each value was and what it is now. |
| `setup` | questions or done | no | For the set-up: questions gives what to ask the person, and done saves their answers. |
| `answers` | an object | no | With setup at done, what the person chose in the dialog just answered, by the names and values of "set"; leave out what they did not answer. |
| `project` | an object | no | The project's commands the person has said yes to, each as it was named to them, in the entries gate, land.steps and tree.setup as "set" takes them: they are saved and committed in the project's file, and nobody is asked again. Of a list give only the entries they agreed to; the others stay in the file. |
| `words` | a text that is not empty | no | With project, the yes they gave after each command was named to them, or in the request where they named the command themselves as it stands, in their own words. Any other yes given before that covers no command: write the commands with "set" instead, and orchestra shows each to the person at once, and commits them after a yes. Where the person is away it shows them before the first one runs; once they have said yes there, make this call without "words", which commits them. Leave it out too where they said yes in an earlier session. |

By hand:

1. Read what is set in my-settings.json, in orchestra's data folder, and in the project's .claude/orchestra/config.json. [docs/configuration.md](configuration.md) says where the first lies, which value counts, and lists every setting with its default.
2. Change one of the person's values in my-settings.json with the Edit tool, once they have said so. Keep a value they named also where it is the default.
3. For the set-up, ask the person how the weekly stop, how thoroughly work is checked, fault reports, pages and, where they typed `/orchestra:setup`, going on after the weekly reset and the model of the agents are to be, and write their answers into that file beside what stands there. Only where the file is missing and they answered nothing, make it with an empty object in it.
4. Change one of the project's values in .claude/orchestra/config.json. Commit that file alone, once the person has said yes to its commands, and not where Git ignores it.
5. [Write it down](#writing-down-what-was-done-by-hand).

### override

Passes the next refusal by rule, once. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `reason` | a text that is not empty | yes | Why the refusal is passed. It goes into the log. |

By hand: A refusal by rule stays a refusal: ask the person.

### unchecked

Turns refusals by rule into log lines for this session, or lets the rules refuse again. Who may call it: you alone, and no script.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `state` | on or off | no | With on a refusal by rule is only a line in the log; with off the rules refuse again. Without it, on. |

By hand: There is no way by hand, since the setting stands in no file. /orchestra:do override passes one refusal.

### plan

Writes the work's plan: its requirements, items and sessions, and what is only context. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `requirements` | a list, each an object, with `id`, `statement`, `source`, `proof`, `kind`, `needs`, `session` | no | The requirements to add, each with statement, source, proof and kind. Each gets its id, REQ-1, REQ-2 and so on. An entry of "id" and "needs" alone sets what a requirement of the plan needs. |
| `from` | a text | no | The path of a file below design/ or specs/ of the work's folder. Each line there of the form "- \<statement> · source: sentence 3 · proof: test: \<what shows it> · needs: REQ-4" that has no id is added, and its id is written into it. |
| `items` | a list, each an object, with `id`, `title`, `paths`, `requirements`, `premises`, `after`, `dropped`, `tier`, `face`, `flows`, `stage` | no | The items to add or to change. A new one gets its id, S1, S2 and so on, by one counter for the work. |
| `context` | a list, each a whole number of at least 1 or a ruling such as "ruling 2" | no | Each sentence of the request, by its number, and each ruling, as "ruling 2", that asks for nothing. |
| `sessions` | a list, each an object, with `name`, `builds`, `buys`, `costs`, `requirements`, `specification`, `preconditions`, `state` | no | The sessions to add or to change. A new one gets its name from the program. |

By hand:

1. Write no key, password or other secret into byhand.md, and put "[removed: looked like a secret]" in its place.
2. Keep the plan in your reply: the requirements with statement, source, proof and what each needs, the items with their requirements, paths, premises and edges, the sessions with what each builds, buys and costs and, for the open one, its level with the reason, and the sentences and rulings that are only context. Write each as one line into byhand.md.
3. Give a new requirement the id behind the highest one. Compare the ids by a search for REQ-[0-9]+ over plan.json, the specification and the briefs.
4. [Write it down](#writing-down-what-was-done-by-hand).

### plan-show

Prints the plan with the state of each requirement and what it leaves out. Who may call it: Claude and you.

It takes no fields.

By hand:

1. Read request.md, rulings.jsonl, amendments.jsonl and plan.json in the work's folder.
2. Name each sentence that no requirement and no amendment cites and that "context" does not hold, and each such ruling whose reach is "work", that closed a finding, or that asks on a page for something else than was recommended there. Leave out a ruling that a later one withdraws or replaces, and one that sets a value.
3. Name each requirement on no item, each item without a requirement, each requirement in no session, each requirement whose source names a withdrawn or replaced ruling and not the one that counts now, and each that needs one of a later session. Leave out what was dropped, carried or amended as not built, and what belongs to a session that has not begun.
4. [Write it down](#writing-down-what-was-done-by-hand).

### estimate

Says when the session is likely to end and what it takes of the week. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `agents` | a list of at least 1 entry, each an object, with `session`, `count` | no | For the approval of a plan and for a specification: how many agents you expect in each session. The answer then gives their share of the week in place of the forecast for the session at hand. |

By hand:

1. Say that there is no computed forecast, and give no figure from memory.
2. [Write it down](#writing-down-what-was-done-by-hand).

### amend

Records where what is built differs from what was planned. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `changes` | a list of at least 1 entry, each an object, with `requirement`, `statement`, `proof`, `kind`, `added`, `notBuilt`, `dropped` | yes | Each requirement that the same reason changes, with what changes of it. |
| `reason` | a text | no | Why. That it is cheaper or easier is no reason. |
| `evidence` | a text | no | What shows that the reason is right: a command with its result, or a place. |
| `costOfReversal` | a text | no | What going back would cost. |
| `ruling` | a whole number of at least 1 | no | The number of the ruling by which the person allowed it. It is needed where a requirement comes from their request or a ruling, but for a new proof alone whose kind is the same or stands further to the front in this order: test or command, driven or evaluation, reading or look. An old proof of the kind look is the person's own look, and any other kind in its place needs the ruling. |

By hand:

1. Ask the person first where the requirement comes from their request or an answer of theirs, or is to be given up. A new proof alone needs no answer where its kind is the same or a stronger one, in the order test or command, driven or evaluation, reading or look, but one that takes the place of their own look does.
2. Write no key, password or other secret into a file, and put "[removed: looked like a secret]" in its place.
3. Write one line for the change into byhand.md: the id of each requirement, its old words word for word, its new words or that it is not built or given up, the reason with what shows it, who decided with the ruling's number, and what going back would cost.
4. Put the new words into the requirement's line wherever it stands below design/ and specs/ of the work's folder.
5. The plan still holds the old words, so give the new ones in the notes of each order that holds the requirement, and by SendMessage to each agent that has such an order.
6. [Write it down](#writing-down-what-was-done-by-hand).

### brief

Renders an agent's order from an item of the plan and a job, and gives the call that starts the agent. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `item` | a text | yes | The id of the plan's item, such as S7. |
| `job` | build, fix, research, exercise, proof, measure, review-proof, check-finding, review-code, review-words, review-intent or read-plan | yes | What the agent does. |
| `notes` | a text that is not empty | no | A few sentences for this agent alone. |
| `paths` | a list, each a text on one line | no | Files the agent is to change beyond those its item names, each relative to the project's folder, or absolute inside the work's own design/ or specs/ folder. |
| `after` | a text | no | The name of an agent of this work that does not run, whose work this one takes up. |
| `findings` | a list of at least 1 entry, each an id such as L-7 | no | For the job fix alone: the ids of the open findings this agent mends, such as L-7, where the item was given those of more than one cause. Left out, it is all of them. |
| `checklists` | a list of at least 1 entry, each a text on one line | no | For the job read-plan alone: the names of the checklists the agent reads by, such as essential. Left out, it is words. |

By hand:

1. Write the order yourself as the prompt of the Agent call: the paths of the guide files in the plugin's guide/ folder, each requirement line of the item from plan.json with its source and proof, and the path of the job's page in the plugin's jobs/ folder.
2. Pass isolation "worktree" on the call for a writer, and for a runner on any job but research, where the project's folder has git.
3. Write no key, password or other secret into byhand.md, and put "[removed: looked like a secret]" in its place.
4. [Write it down](#writing-down-what-was-done-by-hand).

### report

Files your report: once at the end of each round, and again in the same round to replace a call that was refused or wrong. Who may call it: an agent alone.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `status` | done, done-with-concerns or needs-answer | yes | How the round ended: done; done-with-concerns, where something stands that the coordinator should weigh; or needs-answer, where you wait on a question. |
| `summary` | a text | yes | What you did and found, in words a reader who saw none of your work follows, in at most 1,500 bytes. |
| `done` | a list, each an object, with `what`, `evidence` | no | Each thing you did that no other field shows, with the evidence that it holds, such as a command and its exit code. |
| `requirements` | a list, each an object, with `id`, `verdict`, `evidence` | yes | For each requirement id that stands in your order under the heading "Requirements", and for no other: its verdict and the evidence. Give met only where the change, a run or a look shows you that it holds. Where nothing you can open or run here shows whether it does, give not-seen, and as the evidence what would show it. Give met-in-part only for what is missing in the work itself: where all of it is built, and only a step was not run, is not allowed here or is left to a later reader, that is not-seen too. A line you only hold as text gets none: what you find wrong in it goes in findings, and on the job check-finding in besides. Where you read a fix, only the ids it changes something for, and each that its message names. Where neither names any, an empty list. |
| `findings` | a list, each an object, with `title`, `class`, `place`, `harm`, `likelihood`, `repair`, `proof`, `unproven` | no | Each finding: its title; class, one of important, minor and optional; place, its path and symbol; harm; likelihood; repair, the smallest repair; and proof, a command or a quoted passage, or null with unproven true. |
| `questions` | a list, each a text | no | What you need the coordinator or the person to answer. |
| `notVerified` | a list, each a text | no | What you could not check, each with the command that would check it. |
| `wrongInBrief` | a list, each a text | no | Each claim of your order that the files contradict. |
| `besides` | a list, each a text | no | What you met beside your task and left as it was. What you did yourself, such as ending a program you had started, goes in done. |
| `notTested` | a list, each a text, or null | no | A writer's alone, and a writer gives it: what its tests do not reach. Any other agent leaves it out. |
| `riskiestLine` | a text or null | no | A writer's alone, and a writer gives it: the line of its change it trusts least, as path and symbol, or in words that it changed nothing. Any other agent leaves it out. |
| `evidenceHolds` | a list, each an object, or null, with `id`, `holds`, `reason` | no | Given by a reader whose order names the stage slice and has the heading "Requirements": for each requirement id under it, whether its named evidence would fail if the change were taken away, with the reason. Where it reads a fix, only for an id whose evidence the fix changed. A reader at any stage gives it for each requirement that the message on a fix names. Any other agent leaves it out. |
| `verdicts` | a list, each an object, or null, with `entry`, `verdict`, `class`, `proof` | no | Given on the job check-finding alone: for each finding your order names, its ledger id, such as L-7 or shop-L-7, and confirmed, corrected, refuted or not-judged, with the command or the quoted passage that shows it; where the verdict corrects its class or the finding names none, also class, the one it should have. Any other agent leaves it out. |
| `reread` | a list, each an object, or null, with `entry`, `state`, `evidence` | no | Given alone where a message asked you to read a fix, by a page `fix-<n>.md` or, where your order names a stage and no commit, in its own words: for each ledger id the message names, closed or open, with the evidence. Give closed only where the change, a run or a look shows you that the fault is gone. Where nothing you can open or run here shows it, give open and begin the evidence with "Not seen:", with what would show it. Any other agent leaves it out, one on the job read-plan too, which says under done what is mended. |
| `checks` | a list, each an object, or null, with `check`, `exitCode` | no | A writer's alone, and a writer gives it: each check your item names, which are the proofs of its requirements that are a test or a command, with the exit code of its last run on your last commit, also where you changed nothing or stop on a question. Any other agent leaves it out. |
| `unread` | a list, each an object, or null, with `what`, `left` | no | A reader's alone, whose order names the stage whole or final, and it gives it, but not where it reads a fix: each thing the order asks it to read and it did not, such as a step, a file, a sentence or a ruling, with what is left of it. What you know only from a name, a title or another's report is unread. Read what is left yourself while you have room: this field is for what you could not read. A report of an earlier reader is there to look things up in, and is never unread. Name an item by its id alone, such as S7, and give no verdict on its requirements. An empty list says that you read all of it. Any other agent leaves it out. |

By hand:

1. End your turn with your report as your final text, each field of the report under a heading of its own: status, summary, done, requirements, findings, questions, notVerified, wrongInBrief and besides, and for a writer notTested, riskiestLine and checks. A reader adds evidenceHolds at the stage slice and unread at the stages whole and final, the job check-finding verdicts, and who was asked to read a fix reread.
2. Write no file under reports/ yourself: orchestra or the coordinator files that text.

### review

Writes one order for each agent that reads or tries out the work at a stage of its review, and gives the call that starts each. It sends nobody out itself. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `stage` | slice, whole, exercise or final | yes | Which reading is due. A call gives for each agent its name, type, job, checklists, flows and items, the path of its order, and the call of `Agent` that starts it, which you make as it stands. Order no reader with `brief`, but for one that takes up the work of a reader who cannot go on.<br>slice: one item by itself, with `item`. Call it for an agent's item once its report is judged and before `land`, and for a change of your own once `land` has recorded it. It gives one reader, or two, neither told of the other, where the item has the tier `high` or writes where the project says its data lies, or where its change holds more than 1,000 changed lines.<br>whole: how all of it fits together, with no other field. Call it once a session, when the last item has landed and `gate` has passed. It gives none for one item beside which nothing changed, and else one Intent reader for each flow that runs through two or more items and one for all other items and files, one Words reader for all that a person reads and the commit messages, one Code reader where more than texts was made, and one Proof reader where that is more than files of an office program too. Called again before anybody has gone out, it writes the orders anew, such as once `plan` has put the name of a flow right. Called again once a report names something as unread, it gives one more reader for just that. At `thorough` it cuts a work of several items from 6,500 changed lines on into pieces by what belongs together, and gives in place of all these one reader for each piece, one for the places where they meet, and three who follow the records, one path and the words of the person through all of it.<br>exercise: an agent uses what was built as a newcomer would. Without `item` call it beside `whole`: it gives one agent for each flow that runs through two or more items and one for the rest. With `item` it gives one agent for that item: before `land` where its tier is `high` or it writes where the data lies, and after a fix for the repaired item where another agent had tried it out.<br>final: the end of a work of several sessions. With no other field. Call it when the last session has nothing left to build and the earlier proofs have run once more. It gives two readers: one holds the request and every ruling, and one looks for what nobody asked for.<br>At `thorough` a work of one item has two agents in all, both from `slice`: one checks all of it, and one tries to make the harm happen that you name in `harm`. `whole` and `exercise` give none.<br>A review of a change that exists has no item to name: call `slice` with `span` once for each part you cut the range into, then `whole` and `exercise`, each with the same `range`. `whole` and `exercise` go out once the reports of the parts are judged, and not beside them. The orders of the parts name no requirement: give each part its own with `plan` before you call `whole`, whose Intent reader answers them. From 6,500 changed lines on the parts are the pieces, and nobody goes out for one again: the files that no part holds are cut into further pieces, each with a reader.<br>Where the result is in no Git commit, as with research or an answer, call no `slice`. Once the reports are judged, `whole` gives one Intent, one Words and one Proof reader, with one Code reader where the result holds code. They read a copy of the reports and of the files these name as the result.<br>Every other reader reads a state that no later commit changes: a copy of the project at one commit, the change as one file and the commit messages, or for an item that has not landed its writer's own tree. A call is refused, and writes nothing, while the project's `gate` has not passed on the commit to be read, or for an item that has not landed, while a check in its writer's report did not end with 0. |
| `item` | a text | no | The item of the plan, such as S7: for `slice`, and for `exercise` of one item by itself. Beside `fix` or `end` it is the item whose stage is meant. |
| `span` | an object, with `range`, `paths`, `face`, `flows` | no | Only in a review of a change that exists: what is read, since nobody built it here. |
| `harm` | a text | no | For `slice` of the one item, or the one part of a range, at `thorough`, which needs it: the one harm that would hurt somebody most, on one line, such as "a wrong sum that nobody notices". The second agent tries to make it happen. |
| `flow` | a text that is not empty | no | For `exercise` with `item` alone, after a repair: the one flow of the item that the repair touched, by its name in the plan. Without it each flow of the item is tried out again. |
| `fix` | a text that is not empty | no | Has a repair read by those who found the faults: the name of the agent that made it, before it lands, or the Git commit of a repair of your own, once `land` has recorded it. It goes beside a `stage` whose readers found one. It gives the message to send with `SendMessage`, or where the reader would cost more to wake than a new agent, the call of `Agent` for that one, and starts nobody. Of those who found only small things one who ran the program reads and one who only read, and each answers for the others of its kind too. Whoever found something important always reads. Where one of them read at another stage, the answer names that call. The reader then says of each finding whether it is closed. At `slice` it also gives the message for whoever read the item, where that was given a requirement since. |
| `end` | true | no | Closes each open stage of this kind, or the one of `item`, and removes the copy of the project its readers read. Call it once every report of the stage is judged: before that the stage stays open, and the answer names who is missing. It stays open too while something a reader named as unread was given to nobody. A stage that nobody has gone out for closes at once, and its orders are taken back. A session does not end while a stage is open. |

By hand:

1. Where the project has a gate, run it on the commit to be read, and order nobody while it does not end with 0. For an item that has not landed, read `checks` in its writer's report in place of it.
2. Make what is read in review/\<stage>-\<number>/ of the session's folder in the cache: with git worktree add --detach tree \<commit>, git diff \<where the change begins> \<commit> written into change.diff, and git log of the same range into messages.txt. An item that has not landed is read in its writer's tree, with git diff \<the session's branch>...\<the writer's branch> as change.diff. Where the result is in no commit, copy the files the judged reports name into tree/.
3. Add to the session in work.json, under stages, the stage with its number, item, commit, base, tree and the names of its readers.
4. Write the order of each reader as the prompt of an Agent call, in the form the orders in briefs/ have: Stage and Reads in its header, the requirement lines of its items from plan.json, those paths, the files of checklists/ that fit what it reads, and what it is asked. Send out one reader for an item; for the whole at simple one and beside it one who uses the result, and at thorough one for each flow through several items, one for the rest, and one each for code, words and proof. From 6,500 changed lines on cut a work of several items into pieces of 3,400 to 6,500 lines, and send out at thorough one for each piece, one for the places where they meet, and one each for the records, one path and the words of the person.
5. Judge each report. Then remove the copy with git worktree remove, and give the stage its endedAt in work.json.
6. [Write it down](#writing-down-what-was-done-by-hand).

### judge

Judges the report of an agent, enters in the ledger what it leaves open, and names each with all it takes to decide, so that its page need not be opened. The proof of a small finding that is not to be mended now stands on the page alone. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `agent` | a text that is not empty | yes | The agent whose last report is judged, by its name. |
| `verdict` | accepted or sent-back | yes | Give sent-back where the agent has to work on it again. |
| `reason` | a text that is not empty | no | Why, in one sentence. A report that is sent back needs it. |

By hand:

1. Read the page of the agent's last report, reports/\<its name>.\<round>.md in the work's folder, and of each earlier one that was not judged.
2. Name in the line below the agent, the round, whether the report is accepted or sent back, and why.
3. Name there too each requirement the report does not call met, each finding, each thing the agent met beside its task, each question of the agent, and each thing it could not check that is to be tried later. They stand in no list of what is open until each is entered.
4. Name there each entry that the report, where it read a fix, calls closed, as closed as fixed, with the commit it read.
5. Name there each finding whose class an accepted report corrects in its verdicts, with that class.
6. Land a writer's work only where its report is accepted and calls each requirement met or not seen.
7. [Write it down](#writing-down-what-was-done-by-hand).

### settle

Says what becomes of entries of the ledger, opens new ones, and hands on requirements. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `open` | a list, each an object, with `kind`, `text`, `holder`, `trigger`, `class`, `harm`, `likelihood`, `proof`, `stage`, `item`, `options`, `recommended` | no | New entries of the coordinator's own. Where one is refused none is opened. |
| `fix` | a list, each an object, with `id`, `item`, `as` | no | Findings that are fixed in this session, each with the item that fixes it. |
| `weigh` | a list, each an object, with `id`, `class` | no | Findings that matter more than their class says, or that have no class, each with the one it has from now on. Whoever found one still reads its repair. None gets a lower class than whoever found it or an accepted check gave it, and one without a class is never made optional. |
| `ask` | a list, each an object, with `id`, `text`, `options`, `recommended`, `leaves` | no | Findings that are put to the person, or questions of whoever read the requirements. Each becomes a question to them under its own id. |
| `leave` | a list, each an object, with `id`, `holder`, `ruling` | no | Findings, actions, steps and upstream faults that stay open, each with who holds it from now on. |
| `close` | a list, each an object, with `id`, `how`, `evidence` | no | Entries that are done with. Where one is refused none is closed. |
| `carry` | a list, each an object, with `requirement`, `holder`, `ruling` | no | Requirements this session ends without, each with who holds it from now on. |

By hand:

1. Write no key, password or other secret into byhand.md, and put "[removed: looked like a secret]" in its place.
2. For each entry of the ledger, write its id with what becomes of it: the item of the plan that fixes it; or the class it has from now on, where it matters more than was said or had none; or that the person is asked, with the question, its options, the recommended one and the one that leaves it as it is; or who holds it from now on, with the number of the ruling where the person said that it may stay, or nobody for what an agent met beside its task and lies outside the request; or that it is closed, as fixed, not a defect, moot or ruled, with the evidence. Close no claim of an agent on a file, and close a finding of class important as not a defect only where an accepted report of an agent on the job check-finding calls it refuted or corrects its class to optional, and one without a class only once you gave it one.
3. For each new entry, write its kind, its text and who holds it. Add for an action what it waits for, and for a finding its class, its harm and how likely it is.
4. For each requirement this session ends without, write its id and who holds it. Where its source is the person's words, carry it only on their yes, and write the number of that ruling.
5. For an entry that an ended work left, such as shop-L-7, write its evidence into the byhand.md of that work, and delete the one file of that name below waiting/ in orchestra's data folder.
6. [Write it down](#writing-down-what-was-done-by-hand).

### prove

Sets the evidence for one requirement or for several. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `entries` | a list of at least 1 entry, each an object, with `requirements`, `kind`, `what`, `exitCode`, `result`, `commit`, `left` | yes | The proofs. Where one is refused none is taken. |

By hand:

1. Write no key, password or other secret into byhand.md, and put "[removed: looked like a secret]" in its place.
2. Run each proof on the newest commit of the branch of the session, once the work on its item is merged there.
3. Count a reading only where the report stands in reports/, and a look only where the decision stands in rulings.jsonl.
4. For each requirement write its id, the kind of the proof, the command or the place, the exit code or what was read, and the commit.
5. Where the person makes the last step of a requirement themselves, write it as theirs to do.
6. [Write it down](#writing-down-what-was-done-by-hand).

### rule

Records what the person decided, in their words, or takes it back. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `words` | a text that is not empty | no | What the person said, word for word. While a start is under way, call this only after open: before it, the words would go to the work this conversation held until then. |
| `question` | a text that is not empty | no | The question those words answer, as it was put, where they do not say by themselves what was decided. |
| `reach` | question, session or work | no | What it holds for: what was asked alone, this session or this work. What they want from now on is no ruling: a setting goes to config, and anything else into Claude's memory or a CLAUDE.md. |
| `page` | a text | no | The id of the page those words answer, such as 428d, where the person answered it in the chat and left no question of it open. It then waits for them no more. |
| `sets` | an object | no | The settings those words give a value for this session or this work, by the names and values of "set" in config, such as {"thoroughness": "simple"}. |
| `number` | a whole number of at least 1 | no | A ruling that stands, by its number: with "reach" it gets that reach, with "page" it answers that page, and its words stay. |
| `withdraw` | a whole number of at least 1 or a text that is not empty | no | What those words take back: a ruling by its number, or the yes to a command by the command as it stands in the settings. |

By hand:

1. Write no key, password or other secret into byhand.md, and put "[removed: looked like a secret]" in its place.
2. Quote the person's words in one line of byhand.md, and say there whether they hold for this question, this session or this work.
3. Where the words answer all of a page, set the state of its round that waits to "answered" in asked/\<page>.json.
4. To take back the yes to a command, delete the file in policies/ whose "question" is that command.
5. [Write it down](#writing-down-what-was-done-by-hand).

### show

Puts decisions to the person on a page. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `title` | a text that is not empty | no | The page's title. |
| `language` | a text | no | A language tag such as de, for the language the page is written in. en where it is left out. |
| `words` | an object, with `send`, `copy`, `rest`, `background`, `problem`, `example`, `recommended`, `fits`, `change`, `none`, `note`, `askChange`, `askOther`, `fullSize`, `close`, `sending`, `sent`, `copied`, `copyByHand`, `tooLong`, `open`, `openCount`, `given`, `answered`, `needsYou`, `choose`, `chosen`, `overview` | no | The page's own fixed words in another language, each under its key; {n} stands for a number, or in choose and chosen for an option's letter. In English: {"send":"Send","copy":"Copy answers","rest":"Where you tap nothing, the recommendation counts.","background":"Background","problem":"The problem","example":"Example","recommended":"Recommended","fits":"Fits","change":"Change","none":"None of these","note":"Add a note","askChange":"What should change?","askOther":"What instead?","fullSize":"Full size","close":"Close","sending":"Sending","sent":"Sent","copied":"Not sent yet. Your answers are copied: paste them into the conversation.","copyByHand":"Not sent yet. Copy the text below and paste it into the conversation.","tooLong":"Too long to send, so it was copied. Paste it into the conversation.","open":"Open","openCount":"{n} open","given":"Answered","answered":"{n} answered","needsYou":"This one has no recommendation, so it needs your answer.","choose":"Choose {n}","chosen":"{n} chosen","overview":"Overview"}. |
| `items` | a list of at least 1 entry, each an object, with `kind`, `question`, `short`, `heading`, `recommended`, `reason`, `entry`, `options`, `line`, `problem`, `example`, `exhibits` | no | The questions in their order. Each has kind and question, and where wanted short, heading, line, problem, example, entry, and recommended with reason. One of the kind choose has options, 2 to 26, each with name, and where wanted line, meaning and its own exhibits. One of the kind approve needs line, exhibits or both. An exhibit is a picture (file, text, caption, scale) or a drafted text (text, where, meaning). |
| `page` | a text | no | The id of a page, four letters or digits, beside link alone. |
| `link` | a text | no | The https address the page was published at, beside page alone. |

By hand:

1. Ask the person the questions in the dialog, at most four at a time: each with all its options, the recommended one first, and what speaks for it. The dialog takes four options: where a question has more, write them all into its text and offer the likeliest.
2. Name on the lines below each question the whole path of every picture that belongs to it, so that the person can open it.
3. See that rulings.jsonl in the work's folder holds each answer, and record one that is missing with the operation "rule", in the person's words.
4. [Write it down](#writing-down-what-was-done-by-hand).

### answers

Records the answers the person gave on a page. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `block` | a text that is not empty | yes | The whole message with the answers from a page, as the person sent it: the lines from "orchestra answers \<page> round \<round>" on, or the message of the page's button with all that Claude Code put around it. |

By hand:

1. Write no key, password or other secret into byhand.md, and put "[removed: looked like a secret]" in its place.
2. Read what the page asked in asked/\<page>.json in the work's folder: the entry of "rounds" with the round of the answers.
3. Write each item's number, its question, its answer and its note into byhand.md. One left as recommended has the answer in "recommended", and one with a note alone is not decided.
4. Close with the operation "settle" each open question that was answered, and put one with a note alone to the person again.
5. [Write it down](#writing-down-what-was-done-by-hand).

### note

Files one entry for the note of the session, at the moment a thing happens. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `kind` | most-important, mishap, rejected, by-hand or unasked | yes | most-important: the one thing the next session must know. mishap: something went wrong or could have gone better. rejected: a way that was looked at and not taken. by-hand: work done by hand while an operation was broken. unasked: something done that nobody ordered. |
| `text` | a text | yes | What happened, on one line, and only what no file says. For by-hand: the operation, what was done and the evidence. |
| `mechanism` | a text | no | For a mishap: how it came about, on one line. |
| `cost` | a text | no | For a mishap: what it cost, on one line. |
| `rule` | a text | no | For a mishap: the rule it leaves, on one line. |
| `reason` | a text | no | For rejected: why the way was not taken, on one line. |
| `reopenedBy` | a text | no | For rejected: what would make it worth another look, on one line. |
| `job` | build, fix, research, exercise, proof, measure, review-proof, check-finding, review-code, review-words, review-intent, read-plan or check | no | For a mishap that a later agent could repeat, as where the same fault came in a second part: the job of that agent. Each later order for this job in this session then holds the rule, so it has to hold for every part. |
| `replaces` | a whole number of at least 1 | no | The number of an earlier entry of this session whose place this one takes. |

By hand:

1. Write no key, password or other secret into byhand.md, and put "[removed: looked like a secret]" in its place.
2. Give the entry its kind and its text, for a mishap also how it came about, what it cost and the rule it leaves, and for a rejected way why and what would reopen it, all in the line below.
3. [Write it down](#writing-down-what-was-done-by-hand).

### away

Notes that the person is away, or that they are back. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `state` | on or off | yes | on where the person said that they go or stay away. off where they are here after all. |
| `words` | a text | no | With on: the words by which the person said so, as they wrote them. "/orchestra:away" where they typed that alone. |

By hand:

1. As the person leaves: open no dialog, keep each question to them in your reply, and leave a call that asks for their permission until they are back.
2. As they write again: say that they count as back and name what waited. Where work.json in the work's folder still holds the field away, take it out.
3. [Write it down](#writing-down-what-was-done-by-hand).

### stop

Stops orchestra's agents and keeps their work, or lets them finish before a change of account, and starts none until the person goes on. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `finish` | true or false | no | True to let the agents that run finish by themselves, as before a change of account, and stop none. |
| `goOn` | true or false | no | True where the person said to go on: lifts the stop. |

By hand:

1. Stop each of orchestra's agents that runs with Claude Code's own TaskStop, or, before a change of account, let each one end by itself.
2. Make no Agent call and send no message to an agent that has ended, until the person says to go on.

### land

Lands a writer's work on the session's branch, or records a change you committed yourself. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `agent` | a text that is not empty | no | The writer whose work lands, by its name. |
| `item` | a text that is not empty | no | For a change you made and committed yourself, in place of "agent": the id of the plan's item it is for. |
| `commit` | a text | no | Beside item: the commit that holds the change, by the beginning of its name. It lies on the session's branch. |

By hand:

1. Read the writer's tree and branch in its file in agents/, and the session's branch in work.json. Land only where the writer has ended, its tree holds no change of its own that is not committed, and the session's checkout stands on the session's branch. Where git log --oneline \<the session's branch>..\<the writer's branch> names commits of another session, land nothing and ask the person whether that session's work belongs in here. If it does, go on. If it does not, have a new writer take over this writer's own commits alone, by git cherry-pick.
2. Run git merge-base --is-ancestor \<the writer's branch> \<the session's branch>. Where it ends with 0, merge nothing. Run git log --merges --first-parent --format='%H %P' \<the session's branch> then, and look for the line that ends with the commit git rev-parse \<the writer's branch> prints. The first commit of that line is the landing, which stands already: go on with the step that writes it into plan.json. Where no line ends so, the writer has committed nothing, or its work came in with another landing, and there is nothing to write down.
3. In the writer's tree run git merge --no-ff --no-edit \<the session's branch>. At a conflict run git merge --abort, land nothing and have the writer settle it.
4. Of land.steps in .claude/orchestra/config.json, run there each command one of whose patterns matches a path that git -c core.quotePath=false diff --name-only \<the session's branch>...HEAD prints, and commit there what it changed. A command needs the person's yes, which policies/ holds where they gave it for this folder. Where Git prints no path, or a command ends with another exit code than 0, land nothing.
5. Look through the changed paths. Where the person's rules deny one of them to Edit, land nothing and name the path.
6. In the writer's tree run git switch --detach \<the session's branch>, then git merge --no-ff --no-edit \<the writer's branch>, note the commit git rev-parse HEAD names, and run git switch \<the writer's branch>.
7. In the session's checkout run git merge --ff-only --no-overwrite-ignore \<that commit>, and no other merge: one that fails there can throw away the person's changes. Where it ends with another exit code than 0, nothing has landed: tell the person what Git said, and where the branch has moved on, begin again at the second step.
8. Write that commit into landed of the item in plan.json, and name it in the line below.
9. For a change you made and committed yourself none of the steps above is needed. Of land.steps in .claude/orchestra/config.json run each command one of whose patterns matches a path of the change in the session's checkout, with the person's yes as above, and commit what it changed there by its path. Write the newest commit of the change into landed of its item in plan.json, and name each of its commits in the line below. For either kind of landing close, with settle, each finding of the item that it repaired.
10. [Write it down](#writing-down-what-was-done-by-hand).

### gate

Runs the project's own check on the merged result. Who may call it: Claude and you.

It takes no fields.

By hand:

1. Read the entry gate in .claude/orchestra/config.json. Without one there is nothing to run. Run its command in the session's checkout, with the person's yes, which policies/ holds where they gave it for this folder, and read its exit code. Of a list, run each command one of whose patterns matches a file that landed, or in a work without a plan changed in this session, since that command last ended with 0; in doubt run them all.
2. Name each command, its exit code and the commit that git rev-parse HEAD prints in the line below. Run them only where git status lists no file of this work, or none but a change that the person wants left as it is.
3. [Write it down](#writing-down-what-was-done-by-hand).

### discard

Gives up an agent's work and keeps it on its branch for a time, or notes that its tree stays, or takes back an order nobody started on. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `agent` | a text that is not empty | yes | The agent whose work is given up, by its name. Where none has started on the order of that name, the order is taken back. |
| `reason` | a text that is not empty | no | Why it is given up, in one sentence. |
| `keep` | true or false | no | True where the person said to keep its tree: nothing is given up, and no start asks about that tree again. |
| `work` | a text that is not empty | no | The work the agent belongs to, where that one has ended. |

By hand:

1. Where no file of that name stands in agents/, nobody started on its order. Change nothing where the order in briefs/ has a line that opens with Stage: and none that opens with Succeeds:, since a stage of the review waits for that reader, or where the ledger holds an open question to the person on another round of fixes of its item. Otherwise leave the file, since its name stays taken, and put one line and an empty one above its first line: Taken back, and why. Close the start of that name that waits in the ledger, enter each question anew that was closed there with this order as its evidence, and go on with the last step.
2. Read the agent's tree and branch in its file in agents/, which lies in the folder of the agent's own work, also where that work has ended. Go on only where the agent does not run.
3. Where the person said to keep its tree, add the field keptAt with the present time to that file, in the form 2026-01-02T03:04:05+01:00, and change nothing else there. Then run git worktree lock --reason "you told orchestra to keep it" \<the tree> in the main folder, since Claude Code may else delete the tree after some weeks, and go on with the last step.
4. Where git branch --show-current in the tree does not print that branch, run git switch -c \<that branch>-detached there.
5. On Windows delete with rm, and without a slash behind its name, each link that find "\<the tree>" -type l prints and git ls-files in the tree does not, and stop where find ends with another exit code than 0. Git would commit what lies behind it, and empty that folder as it removes the tree.
6. Commit in the tree what is not committed, by git add -A and git commit --no-verify, with the message Unfinished work of \<the agent's name>.
7. Remove the tree from the main folder with git worktree remove \<the tree>, without --force, and leave the branch. Where Git calls it locked, run git worktree unlock \<the tree> first.
8. Open each finding again, with settle, that was closed as fixed with a commit of that branch that never landed.
9. Name the branch, its last commit and the reason in the line below, which goes into the folder of the work that goes on.
10. [Write it down](#writing-down-what-was-done-by-hand).

### undo

Takes back the last landing, or the one named. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `landing` | a text that is not empty | no | The landing to take back, by its commit or its agent's name, or the commit of an undo, which gives the work back. Without it, the last landing. An agent's landing goes by itself. Of a change you made yourself every commit recorded for its item in that session goes, whichever of them is named. Where only one of those commits is to go, take it back yourself: in the session's folder run `git worktree add --detach <a new folder outside the project>`, in that new one `git revert --no-edit <commit>`, and then in the session's folder `git merge --ff-only --no-overwrite-ignore <the commit that made>`. Then call this with the commit you took back, which writes it down and takes nothing else back. Remove the new folder with `git worktree remove --force` in any case. Where Git stopped, make no such call: at a conflict ask the person which change to keep, and else tell them what Git said. |

By hand:

1. Find the landing: the last line of the kind landed in the work's folder log holds it as commit, with its agent and its item. A landing that byhand.md, or a line of that log of the kind note with by-hand, names later than that line is the last one. Where its agent is null, it is a change you made yourself, and each other line landed with that item and no agent belongs to it.
2. Run git log and look for a later commit that says "This reverts commit" and that name: then it is taken back already.
3. In the checkout of the session run git worktree add --detach \<a new folder outside the project>, and in that folder git revert --no-edit -m 1 \<the landing>, without -m 1 where the commit has one parent, as an undo has. For a change of your own in several commits run git revert --no-commit \<each of them, the newest first> and then git commit --no-verify, whose message holds the line "This reverts commit \<its whole name>." for each. At a conflict of one commit ask the person which change to keep, settle it there and run git -c core.editor=true revert --continue. At one of several commits take that folder away, as below, take nothing back and ask the person which change to keep: there git revert --continue would commit a part alone.
4. Note the commit git rev-parse HEAD names in that folder. In the session's checkout run git merge --ff-only --no-overwrite-ignore \<that commit>, and no revert: one that fails there can throw away the person's changes.
5. Run git worktree remove --force \<that folder>.
6. Where the revert or the merge did not go through, change nothing in plan.json and tell the person that nothing was taken back.
7. Never run git clean.
8. In the work's plan.json give the item in its field landed the newest landing of its own that still stands, or take the field out where none does. Say that the item is open again then, and with it its requirements.
9. Open each finding again, with settle, that was closed as fixed with one of these commits as its evidence, or with one that git rev-list \<the landing>^1..\<the landing> lists. An undo of an undo opens none.
10. [Write it down](#writing-down-what-was-done-by-hand).

### end

Ends the session, and with the last one the work, and says what came of it and what is left. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `endsWork` | a text that is not empty | no | The person's own words that the whole work ends here, though something of it is not done or not read. Once all of it is built, "good enough" says so too. Between two stages it takes the next one away. Only where they said so. |
| `nextStage` | a text that is not empty | no | Of a work without a plan that goes in stages, what the next one builds, in a sentence or two and in the words of the list they agreed to. Only where one is still to be built. A start in a new conversation then names it, and `open` begins it under the same name. |

By hand:

1. Go on only where no agent runs, or once the person said to stop those that do and you stopped each with TaskStop.
2. Name each requirement in plan.json that has no evidence and was neither carried, dropped nor amended as not built. Go on only where there is none, or where the person said that the work ends here.
3. Name each agent's tree that git worktree list prints, and leave it.
4. Where a next session is planned, write what was noted in this one, the lines of the kind noted in the log, into notes/\<session>.md in the work's folder.
5. Where none is, name each finding, step, fault of a dependency and question to the person that the ledger holds open, and say that no later start shows them.
6. In work.json write the time into the session's end, in the form 2026-01-02T03:04:05+01:00.
7. Where plan.json names the session, set its state there to "ended". Where the person ended the work, set each session that is still "planned" to "dropped".
8. Where no planned session is left, write into the end of the work itself in work.json the same time as "at", and as "how" "done", or "stopped" where the person ended it.
9. Where a further stage of a work without a plan is still to be built, write what it builds into the session's nextStage in work.json. Where the person no longer wants it, take that field out.
10. Leave the working files in place, and name their folder for the person: the session's, below the work's in the cache root.
11. Tell the person what came of it, what was done and where, how it was checked, what is theirs to do and what is left, each open entry of the ledger and each agent's tree among it, and which session comes next.
12. [Write it down](#writing-down-what-was-done-by-hand).

### remove

Deletes a work, or everything orchestra keeps on this computer, after a question. Who may call it: you alone, and no script.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `work` | a text that is not empty | no | The work to delete. Without it, everything orchestra keeps on this computer. |

By hand: Delete the files and folders yourself that [docs/state.md](state.md#a-work-is-to-go-altogether) lists. Claude never does this by hand.

### render

Renders a page to one picture for each width, and gives the path of each. Who may call it: Claude, you and an agent.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `view` | a text that is not empty | yes | The absolute path of a local file, or an http or https address that needs no sign-in. |
| `widths` | a list of at least 1 entry, each a whole number from 320 to 3840 | yes | The widths the page is laid out at, in pixels, such as [390, 1280]. |
| `height` | a whole number of at least 1 | no | The height of the window, in pixels, times "scale" at most 16384. What lies below it is not in the picture, so give a long page more. A part sized by the window, such as 100vh, grows with it, and what follows that part is in no picture. |
| `scale` | 1 or 2 | no | How many pixels of the picture stand for one of the page. |
| `scheme` | light or dark | no | Whether the page is asked for its light or its dark look. Left out, it follows the setting of this computer. |

By hand:

1. Take the first of these browsers that is there. On Windows: Edge, then the newest msedge.exe under Microsoft\\EdgeCore\\\<version> in the program folders, then Chrome. On macOS and Linux: Chrome, then Chromium, then Edge. Where there is none, say that the page was not rendered. Never open the desktop app's own browser pane for this.
2. Run it once for each width, with a time limit of 20 seconds, and end every process it started where it takes longer: \<browser> --headless --disable-gpu --user-data-dir=\<a new folder> --no-first-run --no-default-browser-check --disable-extensions --hide-scrollbars "--screen-info={\<width × scale>x\<height × scale> devicePixelRatio=\<scale>}" --start-fullscreen --force-device-scale-factor=\<scale> --virtual-time-budget=5000 --screenshot=\<file> \<address>. Add --disable-features=msImplicitSignin on Windows, and --password-store=basic --use-mock-keychain elsewhere. Take no --window-size: it cuts a narrow page off. Ask for no picture of a PDF or of a file of Word, Excel or a slide program: open the PDF itself, or one made from the file.
3. Where the light or the dark look is asked for, add --blink-settings=preferredColorScheme=1 for light or --blink-settings=preferredColorScheme=0 for dark. Run it first with --dump-dom in place of --screenshot, on a page of your own whose script writes whether (prefers-color-scheme: dark) matches, and call no picture light or dark where that page says otherwise.
4. Write each picture under a name that is still free, into your scratch folder, or as the coordinator into captures/ in the folder of the session under the cache root. Render no file and no address that a permission rule keeps Claude from.
5. Delete the new folder after each run, also after one that failed. Look at the width and height of each picture, delete one of another size than you asked for, and name the paths of the others.
6. As an agent, name what you did in your report and leave out the rest of this step. As the coordinator: [write it down](#writing-down-what-was-done-by-hand).

### issue

Writes a report, a question or a wish for orchestra's tracker, with the link that sends it. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `kind` | report, question, wish, fault or security | yes | report: orchestra does something wrong. question: something about orchestra they want to know. wish: something it should do. fault: a fault of its own that it told them of, by its signature. security: a way in which orchestra could give somebody data, a key or a computer that are not theirs; it is told in private, so give nothing beside it. |
| `line` | a text | no | What it is about, on one line and without the kind. It becomes the title. |
| `where` | a text | no | The command, page or part of orchestra it is about, on one line. |
| `what` | a text that is not empty | no | What happened, or what is asked or wished for, with the words of an error where there was one. It becomes public: no path in the home folder, and no name of a project, a work or a person. |
| `expected` | a text that is not empty | no | What they expected in its place, or what the answer is for. |
| `signature` | a text | no | With the kind fault: the twelve hex digits that orchestra named. |

By hand: Read `skills/issue/SKILL.md` in the folder the plugin orchestra is installed in, and follow its part "Without the tool".

## Writing down what was done by hand

Record what you did with the operation `note`, kind `by-hand`, and so each line for byhand.md that you were not allowed to write. Where `note` does not take it, write it as one line into byhand.md in the work's folder, as [docs/state.md](state.md) describes it. Once the operation works again, enter it there too.
