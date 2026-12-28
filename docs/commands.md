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

These are the operations: [`begin`](#begin), [`open`](#open), [`status`](#status), [`doctor`](#doctor), [`config`](#config), [`override`](#override), [`estimate`](#estimate), [`settle`](#settle), [`rule`](#rule), [`show`](#show), [`answers`](#answers), [`away`](#away), [`stop`](#stop), [`gate`](#gate), [`end`](#end), [`remove`](#remove), [`render`](#render), [`issue`](#issue).

### begin

Finds the work that waits in this folder and goes on with it. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `work` | a text | no | The work to go on with, where several wait. |
| `new` | true or false | no | True for a new work. |

By hand:

1. Find the work whose work.json in the data root names this folder and has no end. [docs/state.md](state.md) says at its top where the data root lies.
2. Read the folder's file in held/, named by the first 16 digits that printf %s '\<workspace of work.json>' \| sha256sum prints, on a Mac shasum -a 256, and .json. It may name another conversation whose session has no end. If its log was written in the last five minutes, or in the last hour while an agent is running, say which one it is and ask before going on, unless the session's stoppedAt is set and no agent is recorded as running.
3. Write this conversation into that file: its id as conversation, which the Bash tool holds in CLAUDE_CODE_SESSION_ID, null as title, and the name of the work as work. In agents/ set state to stopped for each agent that is recorded as running and runs no more.
4. Where the open session in work.json has a branch and this folder is no linked worktree, check that branch out with git switch --no-overwrite-ignore --no-guess \<branch>. Where Git refuses, change nothing and tell the person what it said.
5. Where the person typed /orchestra:start and the open session of work.json has a stoppedAt, set it to null, and, where the week lets new agents start, name each open entry of the ledger whose trigger is go-on, slot or reset.
6. Where the person typed /orchestra:start and work.json has the field away, take that field out.
7. Read work.json and the open entries in ledger/ in the work's folder, and say what waits for the person.
8. Where no work waits here, look for one of this folder that has ended and whose last session in work.json has a nextStage: that is what comes next in it. Tell the person, and read its request.md and rulings.jsonl before you build it.
9. Where a work of this folder has no end and its folder holds a plan.json, an earlier orchestra built it by that plan, and nothing goes on with it: write the time into work.json as its end, with how at stopped, tell the person that its files and its Git branch stay, and begin what is left of it as new work.
10. [Write it down](#writing-down-what-was-done-by-hand).

### open

Makes a new work, or takes a further wish into one. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `work` | a text that is not empty | yes | One to three words in lower-case letters and digits, joined by hyphens. |
| `kind` | build, research or question | no | The sort of result asked for. A new work needs it. A review, of a change or of a whole thing as it stands, is `question`. With a later instruction leave it out, and the work keeps its own: build turns a work that only read into one that builds. |
| `request` | a list of at least 1 entry, each a text that is not empty | yes | The request in the words of the person, one text for each sentence; a block they pasted stays one text. For a work that is open here, that ended here or whose next stage `begin` names, a later instruction of theirs that changes what is made, which gets the next numbers. |
| `way` | simple or thorough | no | The level the work is checked at. Without it, the one the person set, or else thorough. With a later instruction, the level from then on. |
| `unchecked` | true or false | no | True where only a few words or a single thing of the look change and a mistake shows at once, and no number that something reckons with, so that nobody checks it, unless more than about 300 lines change, whatever level the person set. It covers this request alone, and beside the level thorough it counts for nothing. |
| `wayReason` | a text | no | Why it is checked at that level. |
| `place` | stay | no | The person's word that no service syncs this folder, where `begin` has a doubt. |
| `base` | a text that is not empty | no | The branch the session begins at, where it is not the project's own. |

By hand:

1. Write no key, password or other secret into work.json or request.md, and put "[removed: looked like a secret]" in its place.
2. For words to add to a work that stands, put each into its request.md under the next number, and go to the last step.
3. For the kind build make nothing in a folder that a service syncs, and set up no Git in the home folder, at the root of a drive or in all of Desktop, Documents or Downloads. Where a sync is not sure, ask the person first.
4. Read the folder's file in held/, named by the first 16 digits that printf %s '\<workspace of work.json>' \| sha256sum prints, on a Mac shasum -a 256, and .json. Where it names another conversation whose session has no end, ask the person before going on, and open nothing while a session of the same work has none.
5. Make the work's folder in the data root, with work.json and request.md as [docs/state.md](state.md) describes them. The workspace is what git rev-parse --show-toplevel prints, and without Git the folder's path with forward slashes, on Windows as C:/Users/ada/shop.
6. Write this conversation into the folder's file in held/: its id as conversation, which the Bash tool holds in CLAUDE_CODE_SESSION_ID, null as title, and the name of the work as work.
7. For the kinds research and question go to the last step.
8. Where the folder has Git and a commit, make the session's branch by git switch --no-overwrite-ignore --no-track -c \<branch> \<base>, and then write it, its base and isBranchOurs at true into work.json. Where Git refuses, change nothing and tell the person what it said. The branch is named as the session. The base is the entry base in .claude/orchestra/config.json, or else the default branch of the remote, which git symbolic-ref --short refs/remotes/origin/HEAD prints; without either leave it out. Start from origin/\<base> where there is no local branch of that name, or where git merge-base --is-ancestor \<base> origin/\<base> ends with 0. In work.json the base stands without origin/ in front. In a linked worktree make none, and write down the one that is checked out, with isBranchOurs at false.
9. Write each part of this step into written/ before you take it. Where the folder has no Git, run git init -b main there, and set core.autocrlf to false and core.longpaths to true. Where it has Git and no commit yet, leave those three out. Where git config user.name or git config user.email prints nothing, set Orchestra and orchestra@localhost for this repository alone, since Git makes no commit without them. Write .claude/worktrees/, .env\*, \*.pem and ~$\* into .git/info/exclude, and make one first Git commit of the rest without private keys and what the rules of the person deny. The sessions stay on that one branch, with isBranchOurs at false.
10. Write into the session in work.json what git rev-parse HEAD prints as beganAt and the paths git -c core.quotePath=false status --porcelain -uall prints as carried, and into remote what git remote get-url origin prints, without a password. Send out nobody before that.
11. [Write it down](#writing-down-what-was-done-by-hand).

### status

Prints where the work stands. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `full` | true or false | no | True for everything in detail. Only the person who types the command gets the short version without it. |

By hand: Read the state files that docs/state.md names ([docs/state.md](state.md)): work.json, held/ and log/.

### doctor

Tests that orchestra can keep its files on this computer. Who may call it: Claude and you.

It takes no fields.

By hand:

1. Read the state files that docs/state.md names ([docs/state.md](state.md)).
2. Write a file in the cache folder and rename it over another, to see that the disk lets you.

### config

Prints the settings in force, or changes some. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `set` | an object, with `usageStopPercent`, `continueAfterReset`, `faultReports`, `publishPages`, `thoroughness`, `agentModel`, `keepWorkingFilesDays`, `base`, `gate`, `tree.setup` | no | The names and their new values, such as {"keepWorkingFilesDays": 30}; null gives a default back. [docs/configuration.md](configuration.md) says what each is for. Say in your reply what each value was and what it is now. |
| `setup` | questions or done | no | For the set-up: questions gives what to ask the person, and done saves their answers. |
| `answers` | an object | no | With setup at done, what the person chose in the dialog just answered, by the names and values of "set"; leave out what they did not answer. |
| `project` | an object | no | The project's commands the person has said yes to, each as it was named to them, in the entries gate and tree.setup as "set" takes them: they are saved and committed in the project's file, and nobody is asked again. Of a list give only the entries they agreed to; the others stay in the file. |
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

### estimate

Says how far the work is, when it is likely to end and what it takes of the week. Who may call it: Claude and you.

It takes no fields.

By hand:

1. Say that there is no computed end, and give no figure from memory.
2. [Write it down](#writing-down-what-was-done-by-hand).

### settle

Opens entries of the ledger, and closes those that are done with. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `open` | a list, each an object, with `kind`, `text`, `holder`, `trigger`, `options`, `recommended` | no | New entries. Where one is refused none is opened. |
| `close` | a list, each an object, with `id`, `how`, `evidence` | no | Entries that are done with. Where one is refused none is closed. |

By hand:

1. Write no key, password or other secret into byhand.md, and put "[removed: looked like a secret]" in its place.
2. For each entry of the ledger that is done with, write its id, how it ended, as fixed, not a defect, moot or ruled, and the evidence.
3. For each new entry, write its kind, its text and who holds it, and for an action what it waits for.
4. For an entry that an ended work left, such as shop-L-7, write its evidence into the byhand.md of that work, and delete the one file of that name below waiting/ in orchestra's data folder.
5. [Write it down](#writing-down-what-was-done-by-hand).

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

### gate

Runs the project's own check on what the work has made. Who may call it: Claude and you.

It takes no fields.

By hand:

1. Read the entry gate in .claude/orchestra/config.json. Without one there is nothing to run. Run its command in the session's checkout, with the person's yes, which policies/ holds where they gave it for this folder, and read its exit code. Of a list, run each command one of whose patterns matches a file that changed in this session since that command last ended with 0; in doubt run them all.
2. Name each command, its exit code and the commit that git rev-parse HEAD prints in the line below. Run them only where git status lists no file of this work, or none but a change that the person wants left as it is.
3. [Write it down](#writing-down-what-was-done-by-hand).

### end

Ends the session, and with the last one the work, and says what came of it and what is left. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `endsWork` | a text that is not empty | no | The person's own words that the whole work ends here, though something of it is not done or not read. Once all of it is built, "good enough" says so too. Between two stages it takes the next one away. Only where they said so. |
| `nextStage` | a text that is not empty | no | Of a work that goes in stages, what the next one builds, in a sentence or two and in the words of the list they agreed to. Only where one is still to be built. A start in a new conversation then names it, and `open` begins it under the same name. |

By hand:

1. Go on only where no agent runs, or once the person said to stop those that do and you stopped each with TaskStop.
2. Go on only once somebody who did not build it has checked what stands, or where the person said that the work ends here.
3. Name each agent's tree that git worktree list prints, and leave it.
4. Name each step, fault of a dependency and question to the person that the ledger holds open, and say that no later start shows them.
5. In work.json write the time into the session's end, in the form 2026-01-02T03:04:05+01:00.
6. Write into the end of the work itself in work.json the same time as "at", and as "how" "done", or "stopped" where the person ended it.
7. Where a further stage of the work is still to be built, write what it builds into the session's nextStage in work.json. Where the person no longer wants it, take that field out.
8. Leave the working files in place, and name their folder for the person: the session's, below the work's in the cache root.
9. Tell the person what came of it, what was done and where, how it was checked, what is theirs to do and what is left, each open entry of the ledger and each agent's tree among it.
10. [Write it down](#writing-down-what-was-done-by-hand).

### remove

Deletes a work, or everything orchestra keeps on this computer, after a question. Who may call it: you alone, and no script.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `work` | a text that is not empty | no | The work to delete. Without it, everything orchestra keeps on this computer. |

By hand: Delete the files and folders yourself that [docs/state.md](state.md#a-work-is-to-go-altogether) lists. Claude never does this by hand.

### render

Renders a page to one picture for each width, and gives the path of each. Who may call it: Claude and you.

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
4. Write each picture under a name that is still free, into captures/ in the folder of the session under the cache root. Render no file and no address that a permission rule keeps Claude from.
5. Delete the new folder after each run, also after one that failed. Look at the width and height of each picture, delete one of another size than you asked for, and name the paths of the others.
6. [Write it down](#writing-down-what-was-done-by-hand).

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

Write what you did as one line into byhand.md in the work's folder, as [docs/state.md](state.md) describes it, and where you may not write there, say it in your reply.
