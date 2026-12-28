// The forms of orchestra's files. The page docs/state.md describes every one.
//
// Each file has its interface here and, below, one schema. The compiler holds the names of a schema's fields to those of
// its interface, but for `LogLine`, which takes any name beside those of its kind. The kinds, and which field may be empty,
// are held by the full values in tests/records.test.ts.
//
// An empty field may stand in a file as `null` or be missing. A reader gets it in one way alone: as `null` where the
// interface has the field always, and as missing where it has it with a `?`.
import { newerRecord } from '../text/records.ts'
import type { FaultReport } from './fault.ts'
import { findMisfit, typesOf } from './json-schema.ts'
import type { Form, JsonObject, JsonValue, Read, Schema } from './types.ts'

// Beside the works

/** A stored yes to a command of the project's file, which the program itself reads later. */
export interface Policy {
  readonly id: string
  /** The person's own words. */
  readonly words: string
  /** The command as it was shown. */
  readonly question: string
  readonly work: string
  readonly at: string
  /** The folder the command runs for, as `workspace` of `work.json` spells it. */
  readonly workspace: string
  /** The SHA-256 of the command's text, in hex, so that a changed command is shown once more. */
  readonly digest: string
}

export const writtenKinds = ['excludeLine', 'git', 'gitConfig'] as const

/** One thing orchestra made or changed outside its two roots. */
export interface WrittenThing {
  readonly kind: (typeof writtenKinds)[number]
  /** A path. */
  readonly target: string
  readonly value: JsonValue
  /** `null` where it was written with no work in the folder, as a project's setting can be. */
  readonly work: string | null
  readonly session: string | null
  readonly at: string
  readonly takenBack: string | null
}

/** An entry that was open when its work ended, as it last stood. */
export interface WaitingEntry extends LedgerEntry {
  readonly work: string
  readonly movedAt: string
}

/** Names the conversation that works in a folder. It bars nobody and never expires. */
export interface Held {
  readonly conversation: string
  /** Its title at that moment. */
  readonly title: string | null
  readonly work: string
}

/**
 * Which work one of orchestra's agents belongs to, by Claude Code's id of it, in `started/`. No source of Claude Code's
 * says so, and the conversation's own work changes with a switch of works in the folder or a clear.
 */
export interface Started {
  readonly work: string
  /** Its name, by which its record and its order stand in the work. */
  readonly name: string
  /** As the `Agent` call named it, such as `general-purpose`. */
  readonly type: string
  /** The session that sent it out. */
  readonly session: string
  /**
   * The conversation that sent it out. The agent reads and writes in its work while the folder's file names that
   * conversation or the one running in this process (`lookFor` in `mod/io/agents.ts`).
   */
  readonly conversation: string
}

/** One fault of orchestra's own, in `issues/`. */
export interface Issue {
  readonly signature: string
  readonly count: number
  readonly firstSeen: string
  readonly lastSeen: string
  readonly report: FaultReport
  /** Whether the person was shown the whole report. Without it a later conversation can still show it. */
  readonly isShown?: boolean
  /** The newer release of orchestra that was named with this fault, so that no other fault names it again. */
  readonly newer?: string
}

// In the folder of a work

export interface Work {
  readonly format: 1
  readonly name: string
  readonly kind: 'build' | 'research' | 'question'
  readonly workspace: string
  readonly remote: string | null
  readonly pluginVersion: string
  readonly createdAt: string
  /** When the person said yes to "Shall I build this?". */
  readonly confirmed: string | null
  readonly end: { readonly at: string; readonly how: 'done' | 'stopped' } | null
  readonly sessions: readonly Session[]
  /** Since when the person is away. Missing where they are not. */
  readonly away?: Away
}

export interface Away {
  readonly since: string
  /** Which of the four notifications this absence has had. */
  readonly told?: readonly ('waits' | 'limit' | 'week' | 'ended')[]
}

export interface Session {
  readonly number: number
  readonly name: string
  readonly branch: string | null
  readonly base: string | null
  readonly conversations: readonly Conversation[]
  readonly start: string
  readonly end: string | null
  /** The level its work is checked at. */
  readonly way: 'quick' | 'simple' | 'thorough'
  readonly wayReason: string | null
  /** When the person stopped the session's agents, and `null` where nothing is stopped or the person went on since. */
  readonly stoppedAt: string | null
  /**
   * Whether the stop that stands is `/orchestra:stop finish`, which lets the agents finish before a change of account, so that
   * the end of the last one tells the person. False or missing where none stands or a plain one came since.
   */
  readonly isSwitching?: boolean
  /** Whether `open` made the session's branch. Only such a one is ever deleted. */
  readonly isBranchOurs?: boolean
  /** The commit the session began at. */
  readonly beganAt?: string
  /** The paths of the person's uncommitted changes that came along on the session's branch. */
  readonly carried?: readonly string[]
  /** When the sweep took the session's working files. */
  readonly sweptAt?: string
  /** Whether the person said yes to usage credits for this session, so that a stop of 100 holds nothing. */
  readonly mayUseCredits?: boolean
  /**
   * What the next stage of the work builds, as it was written down at this session's end. The next session of
   * the work builds it, whichever conversation opens it.
   */
  readonly nextStage?: string
}

export interface Conversation {
  readonly id: string
  /** The title orchestra last set there, `null` too once the person has given the conversation another. */
  readonly title: string | null
  readonly since: string
}

/**
 * One agent of a work. The folder's rules read the four fields that are always there. A record that lacks another one
 * still counts, since a helper at work would otherwise go unnamed when its folder is taken.
 */
export interface Helper {
  readonly name: string
  /** The name of the session that sent it out. */
  readonly session: string
  readonly state: 'dispatched' | 'running' | 'reported' | 'ended' | 'failed' | 'stopped'
  readonly report: string | null
  readonly agentId?: string | null
  readonly type?: string
  readonly job?: string | null
  readonly item?: string | null
  readonly model?: string
  /** As the agent's first `turn.step` carries it: a word such as `high`, or a number. */
  readonly effort?: string | number
  readonly tree?: string | null
  readonly branch?: string | null
  readonly rounds?: number
  readonly dispatchedAt?: string
  readonly lastEventAt?: string | null
  /** Its tree, with the `commit` it began at where that is known. */
  readonly created?: readonly JsonValue[]
  /** The name of the agent whose work it takes up, `null` where it follows none. */
  readonly succeeds?: string | null
  /** When the person said to keep its tree. */
  readonly keptAt?: string
  /** What its requests took so far, in the unit Claude Code reckons in. Only the ratio of two is ever shown. */
  readonly use?: number
  /** The tokens of its conversation as it last ended. */
  readonly tokens?: number
}

/** What the project's set-up left in an agent's tree that git does not ignore, in `set-up.json`. */
export interface LeftBySetUp {
  readonly files: readonly LeftFile[]
}

interface LeftFile {
  /** Relative to the tree. */
  readonly path: string
  /** False for a tracked file that the set-up changed. */
  readonly isNew: boolean
  /**
   * Its size in bytes and its time of change in milliseconds, as `$.fs.list` gives both: 0 for a link and for a file the
   * set-up deleted.
   */
  readonly size: number
  readonly mtimeMs: number
}

/** One line of the ledger. `id` is `L-<n>` by one counter for the work. */
export type LedgerLine = LedgerOpen | LedgerChange | LedgerClose

export interface LedgerOpen extends LedgerEntry {
  readonly event: 'open'
}

/**
 * Gives the changed fields of an entry beside its own. An empty one changes nothing, so no change takes a trigger out, but
 * for `askedAt`, `class` and `ruling`, which `null` takes off.
 */
export interface LedgerChange extends Partial<Omit<LedgerEntry, 'id' | 'at' | 'askedAt' | 'class' | 'ruling'>> {
  readonly askedAt?: string | null
  readonly class?: LedgerEntry['class'] | null
  readonly ruling?: number | null
  readonly id: string
  readonly at: string
  readonly event: 'change'
}

export interface LedgerClose {
  readonly id: string
  readonly at: string
  readonly event: 'close'
  readonly how: string
  readonly evidence: string
}

/** An open obligation. It stays open until a line closes it, whatever session has ended since. */
export interface LedgerEntry {
  readonly id: string
  /** When it was opened. */
  readonly at: string
  /**
   * `action`, `step`, `upstream`, `question`, `dispatch` for an `Agent` call held back, `message` for a message held back,
   * `finding` from an earlier version, or one this release does not know.
   */
  readonly kind: string
  readonly text: string
  /** `coordinator`, `person`, an agent's name or the outside party's. */
  readonly holder: string
  /**
   * What an action waits for: `reported:<NAME>`, `slot` for a free place among the agents that run at once, `go-on` for the
   * person to lift a stop, `reset`, or one this release does not know.
   */
  readonly trigger?: string
  /** With `dispatch` and `message`: the agent whose start or message is held back, by which the entry is found. */
  readonly agent?: string
  // For a question to the person
  readonly options?: readonly string[]
  readonly recommended?: string
  readonly note?: string
  /** When it was put to the person. */
  readonly askedAt?: string
  // For a finding of an earlier version
  readonly class?: 'important' | 'minor' | 'optional'
  /** The number of the ruling by which the person let it stay open. */
  readonly ruling?: number
}

/** One question and its answer. */
export interface Ruling {
  readonly number: number
  readonly at: string
  readonly session: string
  readonly question: string | null
  readonly options: readonly string[]
  readonly recommended: string | null
  /** The person's own words. The program reads no value out of them. */
  readonly answer: string
  readonly reach: 'question' | 'session' | 'work'
  readonly source: 'dialog' | 'chat' | 'page'
  /** The number of an earlier ruling. */
  readonly withdraws: number | null
  /** The settings it gives a value, and the only place the program takes one from. */
  readonly sets: JsonObject | null
  readonly note: string | null
  /** The number of an earlier line on the same matter, which then counts no more. */
  readonly replaces: number | null
  // For an answer from a page alone
  readonly page?: string
  readonly round?: number
  /** The number of the item on the page. */
  readonly item?: number
  readonly marked?: boolean
}

/** What a page that put decisions to the person asked, in `asked/`. */
interface Asked {
  readonly format: 1
  readonly page: string
  readonly session: string
  readonly link: string | null
  readonly rounds: readonly AskedRound[]
}

interface AskedRound {
  readonly round: number
  readonly at: string
  readonly state: 'waiting' | 'answered' | 'replaced'
  /** The number of the ruling of the chat that ended it, or `null`. */
  readonly ruling: number | null
  /** As `show` was given them, each with its `number`, and each picture as its file's path and SHA-256. */
  readonly items: readonly JsonObject[]
}

/** What an agent answered in one round. */
export interface Report {
  readonly name: string
  readonly round: number
  readonly at: string
  /** The commit it looked at, which the program takes from the order or from the message that began the round. */
  readonly commit?: string
  /** Its last message, as it stands. Missing in a report that an earlier version filed in fields. */
  readonly unstructured?: string
}

/**
 * The kinds of the log's lines. `KindFields` names the fields of those the program reads again. Two more carry a field of
 * their own: `stopped` carries `finish`, true where the person let the agents finish, and `ended` carries `state`, one of
 * `ended`, `failed` and `stopped`. docs/state.md lists every kind.
 */
export const logKinds = [
  'opened',
  'wentOn',
  'configured',
  'overridden',
  'refused',
  'fault',
  'usage',
  'reported',
  'ended',
  'messaged',
  'stopped',
  'stopLifted',
  'treeMade',
  'discarded',
  'gateRan',
  'swept',
  'heldPrompt',
  'away',
  'ending',
] as const
export type LogKind = (typeof logKinds)[number]

/** An agent's tree, noted by the agent's id before its set-up starts, since no record knows it yet. */
interface TreeMade {
  /** Claude Code's id of the agent. */
  readonly agentId: string
  readonly path: string
  readonly branch: string
  /** The commit it began at, `null` where nobody knew it. */
  readonly commit: string | null
  /** Whether orchestra made it, and not Claude Code. Only such a one is removed though no agent's record names it. */
  readonly isOurs: boolean
}

interface Discarded {
  /** The name of the agent whose work was given up. */
  readonly agent: string
  /** Each branch that was kept, with its last commit then. The sweep takes one only while it still ends there. */
  readonly branches: readonly { readonly branch: string; readonly tip: string }[]
  readonly reason: string
}

interface GateRan {
  /** The commit it ran on. */
  readonly commit: string
  /** Each command that ran. Where none did, no line is written. */
  readonly commands: readonly {
    readonly command: string
    /** `null` where the command was ended before it gave one. */
    readonly exitCode: number | null
    readonly seconds: number
    /** The path of the file its output went into. */
    readonly output: string
  }[]
  /** Each command that was due beside them and that the person has not allowed to run. */
  readonly notRun?: readonly string[]
}

/** A permission prompt that was refused while the person was away. */
interface HeldPrompt {
  readonly tool: string
  /** What the call was about, such as its command. */
  readonly about: string
  /** The name of the agent that made it, `null` for the coordinator. */
  readonly agent: string | null
}

/** By it the reply of `away` knows a work's first absence. */
interface AwaySet {
  readonly isOn: boolean
}

/** What the person said at an end, and the step that asked for it. */
interface EndStepDone {
  readonly step: string
  readonly words: string
}

/** The fields of the lines that one module writes and another reads again, so that both name them alike. */
interface KindFields {
  readonly heldPrompt: HeldPrompt
  readonly away: AwaySet
  readonly ending: EndStepDone
  readonly treeMade: TreeMade
  readonly discarded: Discarded
  readonly gateRan: GateRan
}

/** What a line of this kind is given beside the fields every line has. */
export type LogFields<K extends LogKind> = K extends keyof KindFields ? KindFields[K] : JsonObject

/** One line of the trace. A reader takes a kind it does not know as it stands. */
export interface LogLine extends JsonObject {
  readonly at: string
  readonly kind: string
  readonly session: string
  readonly conversation: string
}

/** Whether a line is of this kind. `asLogLine` has then held it to the fields of the kind. */
export function isOfKind<K extends keyof KindFields>(
  line: LogLine,
  kind: K,
): line is LogLine & { readonly kind: K } & KindFields[K] {
  return line.kind === kind
}

// The schemas

interface SchemaOf<T> extends Schema {
  readonly type: 'object'
  readonly properties: Readonly<Record<keyof T & string, Schema>>
}

const takesNull = (schema: Schema): Schema => ({
  ...schema,
  type: [...typesOf(schema), 'null'],
  ...(schema.enum ? { enum: [...schema.enum, null] } : {}),
})
/** A field that is always there for a reader. Its default stands in for it where a file leaves it out. */
const orNull = (schema: Schema): Schema => ({ ...takesNull(schema), default: null })

/** An object with these fields. A file may leave out an optional one and one that has a default. */
function object<T>(
  properties: SchemaOf<T>['properties'],
  optional: readonly (keyof T & string)[] = [],
): SchemaOf<T> & { readonly required: readonly string[] } {
  const isOptional = (name: string): boolean => optional.some((one) => one === name)
  const fields = Object.entries<Schema>(properties)
  return {
    type: 'object',
    properties: Object.fromEntries(
      fields.map(([name, schema]) => [name, isOptional(name) ? takesNull(schema) : schema]),
    ) as SchemaOf<T>['properties'],
    required: fields
      .filter(([name, schema]) => !isOptional(name) && schema.default === undefined)
      .map(([name]) => name),
  }
}

const text: Schema = { type: 'string' }
const textOrNull = orNull(text)
/** As `timeAt` writes it, or as Claude Code gives one, so that two moments can be compared. */
const time: Schema = {
  type: 'string',
  pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?(Z|[+-]\\d{2}:\\d{2})$',
  description: 'a time such as 2026-01-02T03:04:05+01:00',
}
const timeOrNull = orNull(time)
/** The place in a list that counts from 1. */
const ordinal: Schema = { type: 'integer', minimum: 1 }
const listOf = (items: Schema): Schema => ({ type: 'array', items })

const policy = object<Policy>({
  id: text,
  words: text,
  question: text,
  work: text,
  at: time,
  workspace: text,
  digest: text,
})

const writtenThing = object<WrittenThing>({
  kind: { enum: writtenKinds },
  target: text,
  value: { default: null },
  work: textOrNull,
  session: textOrNull,
  at: time,
  takenBack: timeOrNull,
})

const ledgerId: Schema = { type: 'string', pattern: '^L-[1-9]\\d*$', description: 'an id such as L-7' }
/** The fields an entry may have beside the ones it always has. */
const besideEntry = {
  trigger: text,
  agent: text,
  options: listOf(text),
  recommended: text,
  note: text,
  askedAt: time,
  class: { enum: ['important', 'minor', 'optional'] },
  ruling: ordinal,
}
const namesBeside = Object.keys(besideEntry) as (keyof typeof besideEntry)[]
const entryFields = { id: ledgerId, at: time, kind: text, text, holder: text, ...besideEntry }

const waitingEntry = object<WaitingEntry>({ ...entryFields, work: text, movedAt: time }, namesBeside)

const held = object<Held>({ conversation: text, title: textOrNull, work: text })

const started = object<Started>({ work: text, name: text, type: text, session: text, conversation: text })

const issue = object<Issue>(
  {
    signature: text,
    count: ordinal,
    firstSeen: time,
    lastSeen: time,
    report: object<FaultReport>({
      signature: text,
      versions: object<FaultReport['versions']>({ plugin: text, claudeCode: text, system: text }),
      where: { type: 'object', properties: { step: takesNull(text) } },
      what: { type: 'object' },
    }),
    isShown: { type: 'boolean' },
    newer: text,
  },
  ['isShown', 'newer'],
)

/** Kinds that an earlier version wrote. Each ran as a question does. */
const formerKinds = ['review', 'plan']

const work = object<Work>(
  {
    format: { enum: [1] },
    name: text,
    kind: { enum: ['build', 'research', 'question', ...formerKinds] },
    workspace: text,
    remote: textOrNull,
    pluginVersion: text,
    createdAt: time,
    confirmed: timeOrNull,
    end: orNull(object<NonNullable<Work['end']>>({ at: time, how: { enum: ['done', 'stopped'] } })),
    sessions: listOf(
      object<Session>(
        {
          number: ordinal,
          name: text,
          branch: textOrNull,
          base: textOrNull,
          conversations: listOf(object<Conversation>({ id: text, title: textOrNull, since: time })),
          start: time,
          end: timeOrNull,
          way: { enum: ['quick', 'simple', 'thorough'] },
          wayReason: textOrNull,
          stoppedAt: timeOrNull,
          isSwitching: { type: 'boolean' },
          isBranchOurs: { type: 'boolean' },
          beganAt: text,
          carried: listOf(text),
          sweptAt: time,
          mayUseCredits: { type: 'boolean' },
          nextStage: text,
        },
        ['isSwitching', 'isBranchOurs', 'beganAt', 'carried', 'sweptAt', 'mayUseCredits', 'nextStage'],
      ),
    ),
    away: object<Away>(
      { since: time, told: listOf({ enum: ['waits', 'limit', 'week', 'ended'] }) },
      ['told'],
    ),
  },
  ['away'],
)

const helper = object<Helper>(
  {
    name: text,
    session: text,
    state: { enum: ['dispatched', 'running', 'reported', 'ended', 'failed', 'stopped'] },
    report: textOrNull,
    agentId: text,
    type: text,
    job: text,
    item: text,
    model: text,
    effort: { type: ['string', 'number'] },
    tree: text,
    branch: text,
    rounds: { type: 'integer', minimum: 0 },
    dispatchedAt: time,
    lastEventAt: time,
    created: { type: 'array' },
    succeeds: text,
    keptAt: time,
    use: { type: 'number', minimum: 0 },
    tokens: { type: 'number', minimum: 0 },
  },
  [
    'agentId',
    'type',
    'job',
    'item',
    'model',
    'effort',
    'tree',
    'branch',
    'rounds',
    'dispatchedAt',
    'lastEventAt',
    'created',
    'succeeds',
    'keptAt',
    'use',
    'tokens',
  ],
)

const leftBySetUp = object<LeftBySetUp>({
  files: listOf(
    object<LeftFile>({ path: text, isNew: { type: 'boolean' }, size: { type: 'number' }, mtimeMs: { type: 'number' } }),
  ),
})

const ledgerEvent: Schema = {
  type: 'object',
  properties: { event: { enum: ['open', 'change', 'close'] } },
  required: ['event'],
}
const ledgerOpen = object<LedgerOpen>({ ...entryFields, event: { enum: ['open'] } }, namesBeside)
const ledgerChange = object<LedgerChange>({ ...entryFields, event: { enum: ['change'] } }, [
  'kind',
  'text',
  'holder',
  ...namesBeside,
])
const ledgerClose = object<LedgerClose>({
  id: ledgerId,
  at: time,
  event: { enum: ['close'] },
  how: text,
  evidence: text,
})

const logLine = object<LogLine>({ at: time, kind: text, session: text, conversation: text })
const kindSchemas: { readonly [K in keyof KindFields]: SchemaOf<KindFields[K]> } = {
  heldPrompt: object<HeldPrompt>({ tool: text, about: text, agent: textOrNull }),
  away: object<AwaySet>({ isOn: { type: 'boolean' } }),
  ending: object<EndStepDone>({ step: text, words: text }),
  treeMade: object<TreeMade>({
    agentId: text,
    path: text,
    branch: text,
    commit: textOrNull,
    isOurs: { type: 'boolean' },
  }),
  discarded: object<Discarded>({
    agent: text,
    branches: listOf(object<Discarded['branches'][number]>({ branch: text, tip: text })),
    reason: text,
  }),
  gateRan: object<GateRan>(
    {
      commit: text,
      commands: listOf(
        object<GateRan['commands'][number]>({
          command: text,
          exitCode: orNull({ type: 'integer' }),
          seconds: { type: 'number' },
          output: text,
        }),
      ),
      notRun: listOf(text),
    },
    ['notRun'],
  ),
}

const ruling = object<Ruling>(
  {
    number: ordinal,
    at: time,
    session: text,
    question: textOrNull,
    options: listOf(text),
    recommended: textOrNull,
    answer: text,
    reach: { enum: ['question', 'session', 'work'] },
    source: { enum: ['dialog', 'chat', 'page'] },
    withdraws: orNull(ordinal),
    sets: orNull({ type: 'object' }),
    note: textOrNull,
    replaces: orNull(ordinal),
    page: text,
    round: ordinal,
    item: ordinal,
    marked: { type: 'boolean' },
  },
  ['page', 'round', 'item', 'marked'],
)

const asked = object<Asked>({
  format: { enum: [1] },
  page: text,
  session: text,
  link: textOrNull,
  rounds: listOf(
    object<AskedRound>({
      round: ordinal,
      at: time,
      state: { enum: ['waiting', 'answered', 'replaced'] },
      ruling: orNull(ordinal),
      items: listOf({ type: 'object' }),
    }),
  ),
})

const report = object<Report>({ name: text, round: ordinal, at: time, commit: text, unstructured: text }, ['commit', 'unstructured'])

/** The schema of each file, or of each line of it, by its name in `files.ts`, so that a check can hold a page to them. */
export const fileSchemas: Readonly<Record<string, Schema>> = {
  'policies/<id>.json': policy,
  'written/<id>.json': writtenThing,
  'waiting/<workspace>/<work>-<id>.json': waitingEntry,
  'held/<workspace>.json': held,
  'started/<agentId>.json': started,
  'issues/<signature>.json': issue,
  '<work>/work.json': work,
  '<work>/rulings.jsonl': ruling,
  '<work>/asked/<page>.json': asked,
  '<work>/log/<k>.jsonl': logLine,
  '<work>/ledger/<k>.jsonl': { anyOf: [ledgerOpen, ledgerChange, ledgerClose] },
  '<work>/agents/<NAME>.json': helper,
  '<work>/reports/<NAME>.<round>.json': report,
  '<work>/<session>/scratch/agent-<id>/set-up.json': leftBySetUp,
}

// The readers

function formOf<T>(schema: SchemaOf<T>): Form<T> {
  return (value) => {
    const misfit = findMisfit(schema, value)
    return misfit === null ? { kind: 'fits', value: settleEmpty(schema, value) as T } : broken(misfit)
  }
}

/**
 * A value that fits, with each field that is `null` or missing as its default, or taken out where it has none. A field
 * the schema does not name stays as it is.
 */
function settleEmpty(schema: Schema, value: JsonValue): JsonValue {
  const { items, properties } = schema
  if (items && Array.isArray(value)) return value.map((item: JsonValue) => settleEmpty(items, item))
  if (!properties || !isObject(value)) return value
  const fields = new Map(Object.entries<JsonValue>(value))
  for (const [name, field] of Object.entries(properties)) {
    const inner = fields.get(name) ?? field.default
    if (inner === undefined) fields.delete(name)
    else fields.set(name, settleEmpty(field, inner))
  }
  return Object.fromEntries(fields)
}

function broken(reason: string): Read<never> {
  return { kind: 'misfit', cause: 'broken', reason }
}

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Asks for the `format` before anything else, since a later form may differ from this one in every other field. */
function versioned<T>(form: Form<T>): Form<T> {
  return (value) => {
    if (!isObject(value) || typeof value.format !== 'number' || value.format <= 1) return form(value)
    const version = typeof value.pluginVersion === 'string' ? value.pluginVersion : null
    return { kind: 'misfit', cause: 'newer', reason: newerRecord(version) }
  }
}

export const asPolicy: Form<Policy> = formOf(policy)
export const asWrittenThing: Form<WrittenThing> = formOf(writtenThing)
export const asWaitingEntry: Form<WaitingEntry> = formOf(waitingEntry)
export const asHeld: Form<Held> = formOf(held)
export const asStarted: Form<Started> = formOf(started)
export const asIssue: Form<Issue> = formOf(issue)
const asAnyWork: Form<Work> = versioned(formOf(work))
/** A work of a kind that is no more reads as a question. */
export const asWork: Form<Work> = (value) => {
  const read = asAnyWork(value)
  return read.kind === 'fits' && formerKinds.includes(read.value.kind) ? { ...read, value: { ...read.value, kind: 'question' } } : read
}
export const asHelper: Form<Helper> = formOf(helper)
export const asLeftBySetUp: Form<LeftBySetUp> = formOf(leftBySetUp)
export const asRuling: Form<Ruling> = formOf(ruling)
export const asAsked: Form<Asked> = versioned(formOf(asked))
export const asReport: Form<Report> = formOf(report)

const asAnyLine: Form<LogLine> = formOf(logLine)
const schemaOfKind: ReadonlyMap<string, Schema> = new Map(Object.entries(kindSchemas))

/** Holds a line of a kind in `KindFields` to the fields of that kind too, and takes every other kind as it stands. */
export const asLogLine: Form<LogLine> = (value) => {
  const read = asAnyLine(value)
  const schema = read.kind === 'fits' ? schemaOfKind.get(read.value.kind) : undefined
  if (read.kind !== 'fits' || schema === undefined) return read
  const misfit = findMisfit(schema, read.value)
  return misfit === null ? { kind: 'fits', value: settleEmpty(schema, read.value) as LogLine } : broken(misfit)
}

const asLedgerOpen = formOf(ledgerOpen)
const asFilledChange = formOf(ledgerChange)
const emptied = ['askedAt', 'class', 'ruling'] as const
/** Leaves a `null` of the fields in `emptied` standing, by which a change takes the field off. */
const asLedgerChange: Form<LedgerChange> = (value) => {
  const read = asFilledChange(value)
  if (read.kind !== 'fits' || !isObject(value)) return read
  const off = Object.fromEntries(emptied.filter((name) => value[name] === null).map((name) => [name, null]))
  return { kind: 'fits', value: { ...read.value, ...off } }
}
const asLedgerClose = formOf(ledgerClose)

/** Looks at `event` first, so that what else does not fit is named for that event alone. */
export const asLedgerLine: Form<LedgerLine> = (value) => {
  const misfit = findMisfit(ledgerEvent, value)
  if (misfit !== null) return broken(misfit)
  const event = isObject(value) ? value.event : undefined
  if (event === 'change') return asLedgerChange(value)
  if (event === 'close') return asLedgerClose(value)
  return asLedgerOpen(value)
}

/**
 * Whether the agent was stopped, ended with an error before it had reported, or was not seen to end. Its copy of the
 * project is kept, since Git names no file in it that it ignores.
 */
export const isCutShort = ({ state, report }: Helper): boolean =>
  state !== 'reported' && state !== 'ended' && (state !== 'failed' || report === null)

/**
 * The entries no line has closed, each as it last stood, in the order they were opened. An id is the entry's that opened
 * it first, so a later `open` of it is passed over, after a `close` too.
 */
export function openEntries(lines: readonly LedgerLine[]): readonly LedgerEntry[] {
  const open = new Map<string, LedgerEntry>()
  const given = new Set<string>()
  for (const line of lines) {
    const { event, ...fields } = line
    const entry = open.get(line.id)
    if (event === 'open' && !given.has(line.id)) open.set(line.id, fields as LedgerEntry)
    else if (event === 'close') open.delete(line.id)
    else if (event === 'change' && entry) {
      const now = Object.entries({ ...entry, ...fields, at: entry.at }).filter(([, value]) => value !== null)
      open.set(line.id, Object.fromEntries(now) as unknown as LedgerEntry)
    }
    if (event === 'open') given.add(line.id)
  }
  return [...open.values()]
}

/**
 * So many ids after the highest that any line holds, so that one is never given twice. It counts in `BigInt`, since a
 * number typed by hand can pass what a `Number` holds exactly, and the id's pattern lets each one parse.
 */
export function nextEntryIds(lines: readonly LedgerLine[], count: number): readonly string[] {
  const highest = lines.reduce((most, { id }) => {
    const number = BigInt(id.slice('L-'.length))
    return number > most ? number : most
  }, 0n)
  return Array.from({ length: count }, (_, index) => `L-${String(highest + BigInt(index + 1))}`)
}

/**
 * What stands in `byhand.md`, one text for each line, without its hyphen. The form of a line is
 * `- <time> · <operation> · <what was done> · <evidence>`, and one that was written otherwise is given all the same.
 */
export function readByHand(text: string): readonly string[] {
  return text
    .split('\n')
    .map((line) => line.trim().replace(/^- +/, ''))
    .filter((line) => line !== '')
}
