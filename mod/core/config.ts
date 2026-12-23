// What can be configured, whose each value is, and which one is in force.
//
// The schema is written here, since a mod cannot import JSON. schema/config.schema.json is its copy for an editor, which
// this command writes anew: node --test --test-update-snapshots checks/config.check.ts
import type { Ruling } from './records.ts'
import type { JsonObject, JsonValue, Schema, Touch } from './types.ts'

/** Whose an entry is. `both`: it is the person's, and a project may set it too. */
type Owner = 'person' | 'project' | 'both'

/** Under which heading an entry is shown to the person: `sharing` is what leaves this computer, `kept` what is kept. */
type Group = 'week' | 'sharing' | 'work' | 'kept' | 'project'

interface Entry extends Schema {
  readonly description: string
  readonly 'x-owner': Owner
  readonly 'x-group': Group
}

const text = { type: 'string', minLength: 1 } as const

/** Commands, each for the paths it is run for. */
const steps = {
  type: 'object',
  properties: {
    command: { ...text, description: 'The command, as it is typed in a shell.' },
    paths: {
      type: 'array',
      items: {
        type: 'string',
        // `mod/core/globs.ts` matches nothing by a pattern that holds one of them, so that the command would never run.
        pattern: '^[^{[]+$',
        description:
          'A path pattern, in which `*`, `**` and `?` stand for other characters and neither `{` nor `[` may stand.',
      },
      description:
        'Path patterns from the root of the repository; the command is run where a changed path matches one.',
    },
  },
  required: ['command', 'paths'],
  additionalProperties: false,
} as const

/** Those of a group stand side by side, in the order in which docs/configuration.md and the set-up show them. */
const entries = {
  usageStopPercent: {
    type: 'integer',
    minimum: 1,
    maximum: 100,
    default: 80,
    description:
      "The share of the week's allowance, in percent, at which no new agent starts; 100 runs to the limit, and where nothing is chosen it is 95 on the plan Ultra.",
    'x-owner': 'person',
    'x-group': 'week',
  },
  continueAfterReset: {
    type: 'boolean',
    default: false,
    description:
      'Whether work that was held at the weekly stop goes on by itself after the weekly reset, where that is at most 24 hours away, the computer is on and the conversation still open; with `false` it waits for you.',
    'x-owner': 'person',
    'x-group': 'week',
  },
  faultReports: {
    type: 'string',
    enum: ['show-first', 'never'],
    default: 'show-first',
    description:
      "What happens to a report of a fault in orchestra's own code: with `show-first` you see each one, and it becomes public on GitHub, under your name, only if you send it; with `never` you are told of the fault alone, and the report stays on this computer.",
    'x-owner': 'person',
    'x-group': 'sharing',
  },
  publishPages: {
    type: 'string',
    enum: ['always', 'ask', 'never'],
    default: 'never',
    description:
      'Whether a page that puts a decision to you may be published to your own Claude account, where a phone can open it: `ask` asks each time, and with `never` the page stays a file.',
    'x-owner': 'person',
    'x-group': 'sharing',
  },
  thoroughness: {
    type: 'string',
    enum: ['auto', 'quick', 'normal', 'thorough'],
    default: 'auto',
    description:
      'How thoroughly work is checked where you say nothing else: with `auto` Claude chooses for each piece of work, and the others name the level.',
    'x-owner': 'person',
    'x-group': 'work',
  },
  reviewFixRounds: {
    type: 'integer',
    minimum: 1,
    maximum: 10,
    default: 2,
    description: 'How many rounds of fixes a reviewed part gets before orchestra stops and asks you.',
    'x-owner': 'both',
    'x-group': 'work',
  },
  fixFindings: {
    type: 'string',
    enum: ['in-session', 'ask', 'important-only'],
    default: 'in-session',
    description:
      'What a session does with what its reviews find: `in-session` fixes it in the same session and asks you first only where the fix is too large or a feature of its own, `ask` fixes what is important and asks you about the rest, and `important-only` fixes what is important and leaves the rest on the list.',
    'x-owner': 'person',
    'x-group': 'work',
  },
  strongestModelFor: {
    type: 'string',
    enum: ['nothing', 'plans-and-designs', 'plans-designs-and-riskiest-review'],
    default: 'nothing',
    description:
      'Which jobs may run on the strongest model, which can bill paid credits: none, the writing of plans and designs, or besides that the review of the riskiest part.',
    'x-owner': 'person',
    'x-group': 'work',
  },
  agentModel: {
    type: 'string',
    enum: ['opus', 'sonnet', 'haiku', 'fable'],
    default: 'opus',
    description:
      "The model orchestra's agents run on, at high effort: another than `opus` is for an account that may not use it, and the variable `ANTHROPIC_DEFAULT_OPUS_MODEL` says which release `opus` means in the whole of Claude Code.",
    'x-owner': 'person',
    'x-group': 'work',
  },
  searchTimeLimitSeconds: {
    type: 'integer',
    minimum: 10,
    maximum: 600,
    default: 120,
    description: 'The time limit of a shell command that only searches files and names no limit of its own.',
    'x-owner': 'person',
    'x-group': 'work',
  },
  keepWorkingFilesDays: {
    type: 'integer',
    minimum: 0,
    maximum: 3650,
    default: 7,
    description:
      "How many days a finished session's working files are kept, and the Git branches with work that was discarded in it.",
    'x-owner': 'person',
    'x-group': 'kept',
  },
  base: {
    ...text,
    description: "The branch sessions start from; where it is not set, the repository's default branch.",
    'x-owner': 'project',
    'x-group': 'project',
  },
  gate: {
    type: ['string', 'array'],
    minLength: 1,
    items: steps,
    description:
      "The project's own check, run on the merged result: one command, or several with the paths each is for; where it is not set, none is run.",
    'x-owner': 'project',
    'x-group': 'project',
  },
  'land.steps': {
    type: 'array',
    items: steps,
    default: [],
    description:
      "The commands run on what is about to land, each where that work changed one of its paths: in an agent's own checkout before its work is merged, and in the person's own folder for a small change the coordinator makes itself.",
    'x-owner': 'project',
    'x-group': 'project',
  },
  'tree.setup': {
    ...text,
    description:
      "The command that makes an agent's fresh checkout able to run the project's tests, such as an install; where it is not set, none is run.",
    'x-owner': 'project',
    'x-group': 'project',
  },
} as const satisfies Readonly<Record<string, Entry>>

export type EntryName = keyof typeof entries

const properties: Readonly<Record<EntryName, Entry>> = entries

export const configSchema = {
  // The newest draft VS Code supports in full: https://code.visualstudio.com/docs/languages/json
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'The configuration of orchestra',
  description:
    "The one schema of the project's file, .claude/orchestra/config.json, and of the person's, my-settings.json. `x-owner` says whose an entry is; `both` is the person's, and a project may set it too. `x-group` says under which heading it is shown.",
  type: 'object',
  properties,
  // The line by which an editor finds this schema. It is no entry.
  patternProperties: { '^\\$schema$': { type: 'string' } },
  additionalProperties: false,
} as const

export function isEntry(name: string): name is EntryName {
  return Object.hasOwn(properties, name)
}

/** What a change of these values touches: the work as soon as one of them is the project's. */
export function touchOf(names: readonly string[]): Touch {
  const arePersons = names.every((name) => isEntry(name) && properties[name]['x-owner'] !== 'project')
  return arePersons ? "the person's values" : 'the work'
}

/** The files a person or a project sets values in. */
export type SettingsFile = 'project' | 'person'

/** Whether an entry counts in this file. One that does not is named by `status` and changes nothing. */
export function countsIn(file: SettingsFile, name: EntryName): boolean {
  const owner = properties[name]['x-owner']
  return owner === file || owner === 'both'
}

/** What can hold a value. Each value was checked against the schema before. */
export interface Layers {
  /** The session that asks: a ruling for one session ends with it. */
  readonly session: string | null
  /** Those of the work, oldest first. */
  readonly rulings: readonly Ruling[]
  readonly project: JsonObject
  readonly person: JsonObject
  /** The repository's default branch, where there is one. */
  readonly defaultBranch: string | null
  /** The plan of the person's account, as `readTier` gives it. It is left out where nobody asked for it. */
  readonly tier?: string | null
}

export interface Setting {
  /** `null` where nothing gives a value. */
  readonly value: JsonValue
  /** `session` and `work` are rulings with that reach. */
  readonly source: 'session' | 'work' | SettingsFile | 'default'
}

/** What counts where nobody set a value. */
function defaultOf(name: EntryName, { defaultBranch, tier }: Layers): JsonValue | undefined {
  if (name === 'base') return defaultBranch
  // Claude Code's own name for the plan Ultra.
  if (name === 'usageStopPercent' && tier === 'max_20x') return 95
  return properties[name].default
}

/** The value of an entry that is in force, and where it came from: the first of these that holds one. */
export function settingOf(name: EntryName, layers: Layers): Setting {
  const ended = new Set(layers.rulings.flatMap(({ withdraws, replaces }) => [withdraws, replaces]))
  const ruled = (reach: 'session' | 'work') =>
    layers.rulings.findLast(
      (ruling) =>
        ruling.reach === reach &&
        (reach === 'work' || ruling.session === layers.session) &&
        !ended.has(ruling.number) &&
        ruling.sets?.[name] !== undefined,
    )?.sets?.[name]
  const held = (file: SettingsFile) => (countsIn(file, name) ? layers[file][name] : undefined)
  const inOrder: readonly (readonly [Setting['source'], JsonValue | undefined])[] = [
    ['session', ruled('session')],
    ['work', ruled('work')],
    ['project', held('project')],
    ['person', held('person')],
    ['default', defaultOf(name, layers)],
  ]
  for (const [source, value] of inOrder) if (value !== undefined && value !== null) return { value, source }
  return { value: null, source: 'default' }
}
