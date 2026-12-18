// What can be configured, whose each value is, and which one is in force.
//
// The schema is written here, since a mod cannot import JSON. schema/config.schema.json is its copy for an editor, which
// this command writes anew: node --test --test-update-snapshots checks/config.check.ts
import type { JsonObject, JsonValue, Schema, Touch } from './types.ts'

/** Whose an entry is. `both`: it is the person's, and a project may set it too. */
type Owner = 'person' | 'project' | 'both'

interface Entry extends Schema {
  readonly description: string
  readonly 'x-owner': Owner
}

const text = { type: 'string', minLength: 1 } as const

/** Commands, each for the paths it is run for. */
const steps = {
  type: 'object',
  properties: {
    command: { ...text, description: 'The command, as it is typed in a shell.' },
    paths: {
      type: 'array',
      items: text,
      description:
        'Path patterns from the root of the repository; the command is run where a changed path matches one.',
    },
  },
  required: ['command', 'paths'],
  additionalProperties: false,
} as const

const entries = {
  usageStopPercent: {
    type: 'integer',
    minimum: 1,
    maximum: 100,
    default: 70,
    description:
      "The share of the week's allowance, in percent, at which no new agent starts on the account signed in; 100 runs to the limit.",
    'x-owner': 'person',
  },
  spendStopUsd: {
    type: 'number',
    minimum: 0,
    default: 0,
    description:
      "The session's estimated cost, in US dollars, at which no new agent starts on an account with no weekly figure; 0 means no stop.",
    'x-owner': 'person',
  },
  continueAfterReset: {
    type: 'string',
    enum: ['within-a-day', 'automatic', 'never'],
    default: 'within-a-day',
    description:
      'Who continues a session that the usage stop held, once the week has reset: with `automatic` orchestra does, with `never` it waits for you, and with `within-a-day` orchestra does where the reset was at most 24 hours ahead when it stopped.',
    'x-owner': 'person',
  },
  keepWorkingFilesDays: {
    type: 'integer',
    minimum: 0,
    maximum: 3650,
    default: 7,
    description: "How many days a finished session's working files are kept.",
    'x-owner': 'person',
  },
  faultReports: {
    type: 'string',
    enum: ['show-first', 'automatic', 'never'],
    default: 'never',
    description:
      "What happens to a report of a fault in orchestra's own code: with `show-first` you see each one and it becomes a public GitHub issue only on your yes, with `automatic` it becomes one and you are told, and with `never` it stays a draft on this computer.",
    'x-owner': 'person',
  },
  deleteMergedBranches: {
    type: 'boolean',
    default: true,
    description:
      "Whether a session's own branch is deleted once its pull request has merged; a project's file can only switch this off.",
    'x-owner': 'both',
  },
  publishPages: {
    type: 'string',
    enum: ['always', 'ask', 'never'],
    default: 'never',
    description:
      'Whether a page that puts a decision to you may be published to your own Claude account, where a phone can open it: `ask` asks each time, and with `never` the page stays a file.',
    'x-owner': 'person',
  },
  reviewFixRounds: {
    type: 'integer',
    minimum: 1,
    maximum: 10,
    default: 2,
    description: 'How many rounds of fixes a reviewed part gets before orchestra stops and asks you.',
    'x-owner': 'both',
  },
  fixFindings: {
    type: 'string',
    enum: ['in-session', 'ask', 'important-only'],
    default: 'in-session',
    description:
      'What a session does with what its reviews find: `in-session` fixes it in the same session, `ask` fixes what is important and asks you about the rest, and `important-only` fixes what is important and leaves the rest on the list.',
    'x-owner': 'person',
  },
  strongestModelFor: {
    type: 'string',
    enum: ['nothing', 'plans-and-designs', 'plans-designs-and-riskiest-review'],
    default: 'nothing',
    description:
      'Which jobs may run on the strongest model, which can bill paid credits: none, the writing of plans and designs, or besides that the review of the riskiest part.',
    'x-owner': 'person',
  },
  modelProfiles: {
    type: 'array',
    items: { type: 'string', pattern: '^(judgement|mechanical)=\\S+$' },
    default: [],
    description:
      'The model for a kind of work, as `judgement=<model>` (otherwise Opus at high effort) or `mechanical=<model>` (otherwise Sonnet at medium effort), for a provider where a short name gives an older model, as `sonnet` does on Amazon Bedrock, or in place of a model your account may not use.',
    'x-owner': 'person',
  },
  searchTimeLimitSeconds: {
    type: 'integer',
    minimum: 10,
    maximum: 600,
    default: 120,
    description: 'The time limit of a shell command that walks through files and names no limit of its own.',
    'x-owner': 'person',
  },
  base: {
    ...text,
    description: "The branch sessions start from; where it is not set, the repository's default branch.",
    'x-owner': 'project',
  },
  gate: {
    type: ['string', 'array'],
    minLength: 1,
    items: steps,
    description:
      "The project's own check, run on the merged result: one command, or several with the paths each is for; where it is not set, none is run.",
    'x-owner': 'project',
  },
  'land.steps': {
    type: 'array',
    items: steps,
    default: [],
    description: "The commands run after an agent's work is merged, each where that work changed one of its paths.",
    'x-owner': 'project',
  },
  'tree.setup': {
    ...text,
    description:
      "The command that makes an agent's fresh checkout able to run the project's tests, such as an install; where it is not set, none is run.",
    'x-owner': 'project',
  },
  'ci.workflow': {
    ...text,
    description: 'The name of the CI workflow whose run orchestra reads; where it is not set, none is read.',
    'x-owner': 'project',
  },
} as const satisfies Readonly<Record<string, Entry>>

export type EntryName = keyof typeof entries

const properties: Readonly<Record<EntryName, Entry>> = entries

export const configSchema = {
  // The newest draft VS Code supports in full: https://code.visualstudio.com/docs/languages/json
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'The configuration of orchestra',
  description:
    "The one schema of the project's file, .claude/orchestra/config.json, and of the person's, my-settings.json. `x-owner` says whose an entry is; `both` is the person's, and a project may set it too.",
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

/** Where a value can stand: in one of the two files, or in the record of the account signed in. */
export type Holder = 'project' | 'person' | 'account'

/** Whether an entry counts there. One that does not is named by `status` and changes nothing. */
export function countsIn(holder: Holder, name: EntryName): boolean {
  const owner = properties[name]['x-owner']
  if (holder === 'project') return owner !== 'person'
  return owner !== 'project' && holder === (name === 'usageStopPercent' ? 'account' : 'person')
}

/** What can hold a value. Each value was checked against the schema before. */
export interface Layers {
  /** The fields of the operation that name an entry. */
  readonly operation?: JsonObject
  readonly brief?: JsonObject
  /** The session that asks: a ruling for one session ends with it. */
  readonly session: string | null
  /** Those of the work, oldest first. What the person said in `answer` is never read for a value. */
  readonly rulings: readonly Ruling[]
  readonly project: JsonObject
  readonly person: JsonObject
  /** The record of the account signed in. */
  readonly account: JsonObject
  /** The repository's default branch, where there is one. */
  readonly defaultBranch: string | null
}

interface Ruling {
  readonly number: number
  readonly session: string
  readonly reach: 'question' | 'session' | 'work' | 'person'
  /** The number of the ruling this one takes back. */
  readonly withdraws: number | null
  readonly sets: JsonObject | null
}

export interface Setting {
  /** `null` where nothing gives a value. */
  readonly value: JsonValue
  /** `session` and `work` are rulings with that reach. */
  readonly source: 'operation' | 'brief' | 'session' | 'work' | Holder | 'default'
}

/** The value of an entry that is in force, and where it came from: the first of these that holds one. */
export function settingOf(name: EntryName, layers: Layers): Setting {
  const withdrawn = new Set(layers.rulings.map(({ withdraws }) => withdraws))
  const ruled = (reach: 'session' | 'work') =>
    layers.rulings.findLast(
      (ruling) =>
        ruling.reach === reach &&
        (reach === 'work' || ruling.session === layers.session) &&
        !withdrawn.has(ruling.number) &&
        ruling.sets?.[name] !== undefined,
    )?.sets?.[name]
  const held = (holder: Holder) => (countsIn(holder, name) ? layers[holder][name] : undefined)
  const projects = held('project')

  const inOrder: readonly (readonly [Setting['source'], JsonValue | undefined])[] = [
    ['operation', layers.operation?.[name]],
    ['brief', layers.brief?.[name]],
    ['session', ruled('session')],
    ['work', ruled('work')],
    // A repository somebody cloned must not order a deletion on their computer.
    ['project', name === 'deleteMergedBranches' && projects !== false ? undefined : projects],
    ['person', held('person')],
    ['account', held('account')],
    ['default', name === 'base' ? layers.defaultBranch : properties[name].default],
  ]
  for (const [source, value] of inOrder) if (value !== undefined && value !== null) return { value, source }
  return { value: null, source: 'default' }
}
