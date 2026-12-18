# The configuration

Every value you can set for orchestra, what it does, and how to change it. None has to be set: an
entry without a value has its default.

The last column says whose an entry is. `person`: it is yours and holds in every project on this
computer. `project`: it is the same for everybody who works on the project, and stands in a file
that is committed with it. `both`: it is yours, and a project may set it too.

| Entry | What it decides | Values | Default | Whose |
| --- | --- | --- | --- | --- |
| `usageStopPercent` | The share of the week's allowance, in percent, at which no new agent starts on the account signed in. 100 runs to the limit | a whole number from 1 to 100 | `70` | `person` |
| `spendStopUsd` | The session's estimated cost, in US dollars, at which no new agent starts on an account with no weekly figure. 0 means no stop | a number, 0 or more | `0` | `person` |
| `continueAfterReset` | Who continues a session that the usage stop held, once the week has reset. `within-a-day`: orchestra, where the reset was at most 24 hours ahead when it stopped, and otherwise it waits for you. `automatic`: always orchestra. `never`: it always waits for you | `within-a-day`, `automatic`, `never` | `within-a-day` | `person` |
| `keepWorkingFilesDays` | How many days a finished session's working files are kept | a whole number from 0 to 3650 | `7` | `person` |
| `faultReports` | What happens to a report of a fault in orchestra's own code. `show-first`: you see each one, and it becomes a public GitHub issue only on your yes. `automatic`: it becomes one, and you are told. `never`: it stays a draft on this computer | `show-first`, `automatic`, `never` | `never` | `person` |
| `deleteMergedBranches` | Whether a session's own branch is deleted once its pull request has merged. A project's file can only switch this off | `true`, `false` | `true` | `both` |
| `publishPages` | Whether a page that puts a decision to you may be published to your own Claude account, where a phone can open it. `ask`: you are asked each time. `never`: the page stays a file | `always`, `ask`, `never` | `never` | `person` |
| `reviewFixRounds` | How many rounds of fixes a reviewed part gets before orchestra stops and asks you | a whole number from 1 to 10 | `2` | `both` |
| `fixFindings` | What a session does with what its reviews find. `in-session`: it fixes it in the same session and asks you first only where the fix is too large or a feature of its own. `ask`: it fixes what is important and asks you about the rest. `important-only`: it fixes what is important and leaves the rest on the list | `in-session`, `ask`, `important-only` | `in-session` | `person` |
| `strongestModelFor` | Which jobs may run on the strongest model, which can bill paid credits: none, the writing of plans and designs, or besides that the review of the riskiest part | `nothing`, `plans-and-designs`, `plans-designs-and-riskiest-review` | `nothing` | `person` |
| `modelProfiles` | The model for a kind of work, in place of Opus at high effort for `judgement` and of Sonnet at medium effort for `mechanical`. It is for a provider where a short name gives an older model, as `sonnet` does on Amazon Bedrock, and for a model your account may not use | a list of `judgement=<model>` and `mechanical=<model>` | `[]` | `person` |
| `searchTimeLimitSeconds` | The time limit of a shell command that walks through files and names no limit of its own | a whole number from 10 to 600 | `120` | `person` |
| `base` | The branch sessions start from | a branch's name | the repository's default branch | `project` |
| `gate` | The project's own check, run on the merged result | a command, or a list of commands with their paths | none | `project` |
| `land.steps` | The commands run after an agent's work is merged, each where that work changed one of its paths | a list of commands with their paths | `[]` | `project` |
| `tree.setup` | The command that makes an agent's fresh checkout able to run the project's tests, such as an install | a command | none | `project` |
| `ci.workflow` | The CI workflow whose runs orchestra reads. Where it is not set, orchestra reads every workflow | a workflow's name | none | `project` |

## Changing a value of yours

Say it in a session that runs orchestra ("keep working files for 30 days"), or type it:

```text
/orchestra:do config set='{"keepWorkingFilesDays": 30}'
```

The reply gives the old value and the new one, and the new one counts from the next time it is read.
`null` in place of a value gives the default back. `/orchestra:do config` alone prints every entry
with the value in force and where it came from.

The values stand in `my-settings.json`, which you can also edit by hand. It lies in the folder
`orchestra` under `~/.local/share` on Windows and Linux and under `~/Library/Application Support` on
macOS, or under the folder `XDG_DATA_HOME` names where that is set. `usageStopPercent` alone stands
elsewhere, since each account has its own: in the account's file in the folder `accounts` beside
`my-settings.json`.

## Changing a value of the project

Edit `.claude/orchestra/config.json` in the project and commit it. `/orchestra:do config set=...`
changes it too, and writes the file with one entry a line, so a project that formats its JSON may
reformat it after a change. The dot in a name such as `land.steps` is a part of the name:

```json
{
  "gate": "npm test",
  "land.steps": [{ "command": "npm ci", "paths": ["package-lock.json"] }],
  "tree.setup": "npm ci"
}
```

[The schema](../schema/config.schema.json) describes both files for an editor.

## Which value counts

The first of these that holds one:

1. the field of the operation that is called;
2. the order an agent was given;
3. what you said for this session;
4. what you said for this work;
5. the project's file;
6. your own file, or for `usageStopPercent` the file of the account signed in;
7. the default.

The project's file counts for the project's entries and for the two marked `both` alone, so a
repository you cloned can change nothing else you chose. `deleteMergedBranches` it can only switch
off. An entry in the wrong file and a name orchestra does not know change nothing, and
`/orchestra:status` names them.
