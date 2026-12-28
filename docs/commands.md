<!-- Generated from skills/ and mod/ops/registry.ts by checks/commands-page.ts: change those and never this page. -->

# The commands and the operations

Every command of orchestra you can type, and every operation behind them: what it does, who may call it and what it takes.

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

The words below are those Claude works by. In them "the person" is you, "the coordinator" is the Claude you talk to, an agent is a helper it sends out, and "you" is whoever makes the call.

Where an operation breaks or orchestra [does not load](state.md#where-orchestra-does-not-load), the work goes on without it. Whatever orchestra does by itself Claude can also do by hand, and it says at the end what was not recorded. What was refused stays refused, and what is for the person alone stays theirs.

These are the operations: [`begin`](#begin), [`open`](#open), [`status`](#status), [`doctor`](#doctor), [`config`](#config), [`override`](#override), [`estimate`](#estimate), [`settle`](#settle), [`rule`](#rule), [`show`](#show), [`answers`](#answers), [`away`](#away), [`stop`](#stop), [`gate`](#gate), [`end`](#end), [`remove`](#remove), [`render`](#render), [`issue`](#issue).

### begin

Finds the work that waits in this folder and goes on with it. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `work` | a text | no | The work to go on with, where several wait. |
| `new` | true or false | no | True for a new work. |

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

### status

Prints where the work stands. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `full` | true or false | no | True for everything in detail. Only the person who types the command gets the short version without it. |

### doctor

Tests that orchestra can keep its files on this computer. Who may call it: Claude and you.

It takes no fields.

### config

Prints the settings in force, or changes some. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `set` | an object, with `usageStopPercent`, `continueAfterReset`, `faultReports`, `publishPages`, `thoroughness`, `agentModel`, `keepWorkingFilesDays`, `base`, `gate`, `tree.setup` | no | The names and their new values, such as {"keepWorkingFilesDays": 30}; null gives a default back. [docs/configuration.md](configuration.md) says what each is for. Say in your reply what each value was and what it is now. |
| `setup` | questions or done | no | For the set-up: questions gives what to ask the person, and done saves their answers. |
| `answers` | an object | no | With setup at done, what the person chose in the dialog just answered, by the names and values of "set"; leave out what they did not answer. |
| `project` | an object | no | The project's commands the person has said yes to, each as it was named to them, in the entries gate and tree.setup as "set" takes them: they are saved and committed in the project's file, and nobody is asked again. Of a list give only the entries they agreed to; the others stay in the file. |
| `words` | a text that is not empty | no | With project, the yes they gave after each command was named to them, or in the request where they named the command themselves as it stands, in their own words. Any other yes given before that covers no command: write the commands with "set" instead, and orchestra shows each to the person at once, and commits them after a yes. Where the person is away it shows them before the first one runs; once they have said yes there, make this call without "words", which commits them. Leave it out too where they said yes in an earlier session. |

### override

Passes the next refusal by rule, once. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `reason` | a text that is not empty | yes | Why the refusal is passed. It goes into the log. |

### estimate

Says how far the work is, when it is likely to end and what it takes of the week. Who may call it: Claude and you.

It takes no fields.

### settle

Opens entries of the ledger, and closes those that are done with. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `open` | a list, each an object, with `kind`, `text`, `holder`, `options`, `recommended` | no | New entries. Where one is refused none is opened. |
| `close` | a list, each an object, with `id`, `how`, `evidence` | no | Entries that are done with. Where one is refused none is closed. |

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

### answers

Records the answers the person gave on a page. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `block` | a text that is not empty | yes | The whole message with the answers from a page, as the person sent it: the lines from "orchestra answers \<page> round \<round>" on, or the message of the page's button with all that Claude Code put around it. |

### away

Notes that the person is away, or that they are back. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `state` | on or off | yes | on where the person said that they go or stay away. off where they are here after all. |
| `words` | a text | no | With on: the words by which the person said so, as they wrote them. "/orchestra:away" where they typed that alone. |

### stop

Stops orchestra's agents and keeps their work, or lets them finish before a change of account, and starts none until the person goes on. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `finish` | true or false | no | True to let the agents that run finish by themselves, as before a change of account, and stop none. |
| `goOn` | true or false | no | True where the person said to go on: lifts the stop. |

### gate

Runs the project's own check on what the work has made. Who may call it: Claude and you.

It takes no fields.

### end

Ends the session, and with the last one the work, and says what came of it and what is left. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `endsWork` | a text that is not empty | no | The person's own words that the whole work ends here, though something of it is not done or not read. Once all of it is built, "good enough" says so too. Between two stages it takes the next one away. Only where they said so. |
| `nextStage` | a text that is not empty | no | Of a work that goes in stages, what the next one builds, in a sentence or two and in the words of the list they agreed to. Only where one is still to be built. A start in a new conversation then names it, and `open` begins it under the same name. |

### remove

Deletes a work, or everything orchestra keeps on this computer, after a question. Who may call it: you alone, and no script.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `work` | a text that is not empty | no | The work to delete. Without it, everything orchestra keeps on this computer. |

### render

Renders a page to one picture for each width, and gives the path of each. Who may call it: Claude and you.

| Field | Takes | Needed | What it is for |
| --- | --- | --- | --- |
| `view` | a text that is not empty | yes | The absolute path of a local file, or an http or https address that needs no sign-in. |
| `widths` | a list of at least 1 entry, each a whole number from 320 to 3840 | yes | The widths the page is laid out at, in pixels, such as [390, 1280]. |
| `height` | a whole number of at least 1 | no | The height of the window, in pixels, times "scale" at most 16384. What lies below it is not in the picture, so give a long page more. A part sized by the window, such as 100vh, grows with it, and what follows that part is in no picture. |
| `scale` | 1 or 2 | no | How many pixels of the picture stand for one of the page. |
| `scheme` | light or dark | no | Whether the page is asked for its light or its dark look. Left out, it follows the setting of this computer. |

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
