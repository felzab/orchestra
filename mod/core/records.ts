// The forms of orchestra's files. The page docs/state.md describes every one.
//
// Each file has its interface here and, below, one schema. The compiler holds the names of a schema's fields to those of
// its interface, but for `LogLine`, which takes any name. The kinds, and which field may be empty, are held by the full
// values in tests/records.test.ts.
//
// An empty field may stand in a file as `null` or be missing. A reader gets it in one way alone: as `null` where the
// interface has the field always, and as missing where it has it with a `?`.
import { recordSentences } from '../text/records.ts'
import type { FaultReport } from './fault.ts'
import { findMisfit, typesOf } from './json-schema.ts'
import type { Form, JsonObject, JsonValue, Read, Schema } from './types.ts'

// Beside the works

/** A standing answer. */
export interface Policy {
  readonly id: string
  /** The person's own words. */
  readonly words: string
  readonly question: string | null
  readonly argument: string | null
  readonly work: string
  readonly at: string
}

/**
 * One Claude account, in a file named by its digest: the SHA-256, in lower-case hex, of the signed-in address in lower
 * case. It holds no credential and nothing of the login record, and an address only where the person typed one as `name`.
 */
export interface Account {
  readonly firstSeen: string
  readonly name: string | null
  readonly usageStopPercent: number | null
  /** Whether the person was asked for the stop. */
  readonly stopAsked: boolean
  /** `resetsAt` is missing where Claude Code did not say it. */
  readonly lastReading: { readonly percent: number; readonly resetsAt?: string; readonly at: string } | null
  readonly lastSignedIn: string
}

/** What is known of one configuration folder of Claude Code's. */
export interface AccountFolder {
  /** The digest of the account recognised last there. */
  readonly account: string
  /** The digest the last comparison with WSL was made for. */
  readonly comparedWithWsl: string | null
}

export const writtenKinds = [
  'excludeLine',
  'git',
  'gitConfig',
  'copiedFolder',
  'projectConfig',
  'page',
  'issue',
  'pullRequest',
  'comment',
] as const

/** One thing orchestra made or changed outside its two roots. */
export interface WrittenThing {
  readonly kind: (typeof writtenKinds)[number]
  /** A path or a link. */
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

/** One fault of orchestra's own, in `issues/`. */
export interface Issue {
  readonly signature: string
  readonly count: number
  readonly firstSeen: string
  readonly lastSeen: string
  readonly report: FaultReport
  /** A link, `draft`, or `null` where nothing was filed. */
  readonly filed: string | null
}

/** A draft of a question or a wish. It lies beside the faults and has no `signature`. */
export interface IssueDraft {
  readonly kind: string
  readonly title: string
  /** Each section's text by its heading. */
  readonly sections: JsonObject
}

// In the folder of a work

export interface Work {
  readonly format: 1
  readonly name: string
  readonly kind: 'build' | 'research' | 'question' | 'review' | 'plan'
  readonly workspace: string
  readonly remote: string | null
  /** Each `null` until the session that looks for it has run. */
  readonly capabilities: Readonly<Record<'git' | 'remote' | 'publish' | 'browser' | 'gh' | 'ci', boolean | null>>
  readonly pluginVersion: string
  readonly createdAt: string
  /** When the person said yes to the playback. */
  readonly confirmed: string | null
  readonly copiedFrom: string | null
  readonly sentOn: SentOn | null
  readonly end: { readonly at: string; readonly how: 'done' | 'stopped' } | null
  readonly sessions: readonly Session[]
}

/** Orchestra itself sent the person to a new conversation, which therefore takes the folder without a question. */
export interface SentOn {
  readonly reason: 'copy' | 'git' | 'outerRepository' | 'account'
  readonly at: string
  /** The account left, for the reason `account`. */
  readonly from?: string
}

export interface Session {
  readonly number: number
  readonly name: string
  readonly branch: string | null
  readonly base: string | null
  readonly conversations: readonly Conversation[]
  readonly start: string
  readonly end: string | null
  readonly account: string | null
  readonly way: 'small' | 'full'
  readonly wayReason: string | null
  /** `null` for "not counted". */
  readonly changedLinesAtOpen: number | null
  readonly unchecked: boolean
}

export interface Conversation {
  readonly id: string
  /** The title orchestra last set there. */
  readonly title: string | null
  readonly since: string
}

export interface Plan {
  readonly format: 1
  readonly sessions: readonly PlannedSession[]
}

export interface PlannedSession {
  readonly number: number
  readonly name: string
  readonly state: 'planned' | 'running' | 'ended' | 'dropped'
  /** A path in the work's folder. */
  readonly specification: string | null
  readonly preconditions: readonly Precondition[]
}

/** What has to hold before a session begins. It has a `command` or a `requirement`. */
export interface Precondition {
  readonly text: string
  /** The program and its arguments. Exit code 0 says that it holds. */
  readonly command?: readonly string[]
  /** The id of a requirement. */
  readonly requirement?: string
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
  readonly effort?: string
  readonly tree?: string | null
  readonly branch?: string | null
  readonly tip?: string | null
  readonly rounds?: number
  readonly dispatchedAt?: string
  readonly lastEventAt?: string | null
  /** The things made for it, each written down before it is made. */
  readonly created?: readonly JsonValue[]
}

/** One line of the ledger. `id` is `L-<n>` by one counter for the work. */
export type LedgerLine = LedgerOpen | LedgerChange | LedgerClose

export interface LedgerOpen extends LedgerEntry {
  readonly event: 'open'
}

/** Gives the changed fields of an entry beside its own. */
export interface LedgerChange extends Partial<Omit<LedgerEntry, 'id' | 'at'>> {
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
  /** `finding`, `action`, `step`, `upstream`, `question`, or one this release does not know. */
  readonly kind: string
  readonly text: string
  /** `coordinator`, `person`, an agent's name or the outside party's. */
  readonly holder: string
  /**
   * What an action waits for: `landed:<NAME>`, `reported:<NAME>`, `ci`, `merged:<n>`, `slot`, `reset`, or one this
   * release does not know.
   */
  readonly trigger?: string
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
  readonly reach: 'question' | 'session' | 'work' | 'person'
  readonly source: 'dialog' | 'chat' | 'page'
  /** The number of an earlier ruling. */
  readonly withdraws: number | null
  /** The settings it gives a value, and the only place the program takes one from. */
  readonly sets: JsonObject | null
}

/** One deviation from the plan. */
export interface Amendment {
  readonly id: string
  readonly at: string
  readonly requirement: string
  readonly planned: string
  readonly built: string
  readonly reason: string
  readonly evidence: string
  readonly decidedBy: string
  /** The number of the ruling, where the person was asked. */
  readonly ruling: number | null
  readonly specificationLines: readonly string[]
  readonly costOfReversal: string
}

export const logKinds = [
  'opened',
  'wentOn',
  'configured',
  'overridden',
  'unchecked',
  'checked',
  'refused',
  'byHand',
  'fault',
  'usage',
] as const
export type LogKind = (typeof logKinds)[number]

/** One line of the trace. A reader takes a kind it does not know as it stands. */
export interface LogLine extends JsonObject {
  readonly at: string
  readonly kind: string
  readonly session: string
  readonly conversation: string
}

// The schemas

interface SchemaOf<T> extends Schema {
  readonly type: 'object'
  readonly properties: Readonly<Record<keyof T & string, Schema>>
}

const takesNull = (schema: Schema): Schema => ({ ...schema, type: [...typesOf(schema), 'null'] })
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
const flag: Schema = { type: 'boolean' }
/** As `timeAt` writes it, or as Claude Code gives one, so that two moments can be compared. */
const timePattern = '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?(Z|[+-]\\d{2}:\\d{2})$'
const time: Schema = {
  type: 'string',
  pattern: timePattern,
  description: 'a time such as 2026-01-02T03:04:05+01:00',
}
const timeOrNull = orNull(time)
/** The place in a list that counts from 1. */
const ordinal: Schema = { type: 'integer', minimum: 1 }
const listOf = (items: Schema): Schema => ({ type: 'array', items })

const policy = object<Policy>({
  id: text,
  words: text,
  question: textOrNull,
  argument: textOrNull,
  work: text,
  at: time,
})

const account = object<Account>({
  firstSeen: time,
  name: textOrNull,
  usageStopPercent: orNull({ type: 'integer', minimum: 1, maximum: 100 }),
  stopAsked: flag,
  lastReading: orNull(
    object<NonNullable<Account['lastReading']>>({ percent: { type: 'number' }, resetsAt: time, at: time }, [
      'resetsAt',
    ]),
  ),
  lastSignedIn: time,
})

const accountFolder = object<AccountFolder>({ account: text, comparedWithWsl: textOrNull })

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
const entryFields = { id: ledgerId, at: time, kind: text, text, holder: text, trigger: text }

const waitingEntry = object<WaitingEntry>({ ...entryFields, work: text, movedAt: time }, ['trigger'])

const held = object<Held>({ conversation: text, title: textOrNull, work: text })

const issue = object<Issue>({
  signature: text,
  count: ordinal,
  firstSeen: time,
  lastSeen: time,
  report: object<FaultReport>({
    signature: text,
    versions: object<FaultReport['versions']>({ plugin: text, claudeCode: text, system: text }),
    where: { type: 'object', properties: { step: takesNull(text) } },
    what: { type: 'object' },
    payload: { type: 'object' },
    around: { type: 'object' },
  }),
  filed: textOrNull,
})

const issueDraft = object<IssueDraft>({ kind: text, title: text, sections: { type: 'object' } })

const isThere = orNull(flag)

const work = object<Work>({
  format: { enum: [1] },
  name: text,
  kind: { enum: ['build', 'research', 'question', 'review', 'plan'] },
  workspace: text,
  remote: textOrNull,
  capabilities: object<Work['capabilities']>({
    git: isThere,
    remote: isThere,
    publish: isThere,
    browser: isThere,
    gh: isThere,
    ci: isThere,
  }),
  pluginVersion: text,
  createdAt: time,
  confirmed: timeOrNull,
  copiedFrom: textOrNull,
  sentOn: orNull(
    object<SentOn>({ reason: { enum: ['copy', 'git', 'outerRepository', 'account'] }, at: time, from: text }, ['from']),
  ),
  end: orNull(object<NonNullable<Work['end']>>({ at: time, how: { enum: ['done', 'stopped'] } })),
  sessions: listOf(
    object<Session>({
      number: ordinal,
      name: text,
      branch: textOrNull,
      base: textOrNull,
      conversations: listOf(object<Conversation>({ id: text, title: textOrNull, since: time })),
      start: time,
      end: timeOrNull,
      account: textOrNull,
      way: { enum: ['small', 'full'] },
      wayReason: textOrNull,
      changedLinesAtOpen: orNull({ type: 'integer', minimum: 0 }),
      unchecked: flag,
    }),
  ),
})

const plan = object<Plan>({
  format: { enum: [1] },
  sessions: listOf(
    object<PlannedSession>({
      number: ordinal,
      name: text,
      state: { enum: ['planned', 'running', 'ended', 'dropped'] },
      specification: textOrNull,
      preconditions: listOf(
        object<Precondition>({ text, command: { ...listOf(text), minItems: 1 }, requirement: text }, [
          'command',
          'requirement',
        ]),
      ),
    }),
  ),
})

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
    effort: text,
    tree: text,
    branch: text,
    tip: text,
    rounds: { type: 'integer', minimum: 0 },
    dispatchedAt: time,
    lastEventAt: time,
    created: { type: 'array' },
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
    'tip',
    'rounds',
    'dispatchedAt',
    'lastEventAt',
    'created',
  ],
)

const ledgerEvent: Schema = {
  type: 'object',
  properties: { event: { enum: ['open', 'change', 'close'] } },
  required: ['event'],
}
const ledgerOpen = object<LedgerOpen>({ ...entryFields, event: { enum: ['open'] } }, ['trigger'])
const ledgerChange = object<LedgerChange>({ ...entryFields, event: { enum: ['change'] } }, [
  'kind',
  'text',
  'holder',
  'trigger',
])
const ledgerClose = object<LedgerClose>({
  id: ledgerId,
  at: time,
  event: { enum: ['close'] },
  how: text,
  evidence: text,
})

const logLine = object<LogLine>({ at: time, kind: text, session: text, conversation: text })

const ruling = object<Ruling>({
  number: ordinal,
  at: time,
  session: text,
  question: textOrNull,
  options: listOf(text),
  recommended: textOrNull,
  answer: text,
  reach: { enum: ['question', 'session', 'work', 'person'] },
  source: { enum: ['dialog', 'chat', 'page'] },
  withdraws: orNull(ordinal),
  sets: orNull({ type: 'object' }),
})

const amendment = object<Amendment>({
  id: { type: 'string', pattern: '^AM-[1-9]\\d*$', description: 'an id such as AM-7' },
  at: time,
  requirement: text,
  planned: text,
  built: text,
  reason: text,
  evidence: text,
  decidedBy: text,
  ruling: orNull(ordinal),
  specificationLines: listOf(text),
  costOfReversal: text,
})

/** The schema of each file, or of each line of it, by its name in `files.ts`, so that a check can hold a page to them. */
export const fileSchemas: Readonly<Record<string, Schema>> = {
  'policies/<id>.json': policy,
  'accounts/<digest>.json': account,
  'accounts/at-<key>.json': accountFolder,
  'written/<id>.json': writtenThing,
  'waiting/<workspace>/<work>-<id>.json': waitingEntry,
  'held/<workspace>.json': held,
  'issues/<signature>.json': issue,
  'issues/<id>.json': issueDraft,
  '<work>/work.json': work,
  '<work>/plan.json': plan,
  '<work>/rulings.jsonl': ruling,
  '<work>/amendments.jsonl': amendment,
  '<work>/log/<k>.jsonl': logLine,
  '<work>/ledger/<k>.jsonl': { anyOf: [ledgerOpen, ledgerChange, ledgerClose] },
  '<work>/agents/<NAME>.json': helper,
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
    return { kind: 'misfit', cause: 'newer', reason: recordSentences.newer(version) }
  }
}

const asFilledPlan = formOf(plan)

/** The place of the first precondition with neither a command nor a requirement. */
function findBare({ sessions }: Plan): string | null {
  for (const [number, { preconditions }] of sessions.entries()) {
    const index = preconditions.findIndex((one) => one.command === undefined && one.requirement === undefined)
    if (index >= 0) return `sessions[${String(number)}].preconditions[${String(index)}]`
  }
  return null
}

export const asPolicy: Form<Policy> = formOf(policy)
export const asAccount: Form<Account> = formOf(account)
export const asAccountFolder: Form<AccountFolder> = formOf(accountFolder)
export const asWrittenThing: Form<WrittenThing> = formOf(writtenThing)
export const asWaitingEntry: Form<WaitingEntry> = formOf(waitingEntry)
export const asHeld: Form<Held> = formOf(held)
export const asIssue: Form<Issue> = formOf(issue)
export const asIssueDraft: Form<IssueDraft> = formOf(issueDraft)
export const asWork: Form<Work> = versioned(formOf(work))
export const asPlan: Form<Plan> = versioned((value) => {
  const read = asFilledPlan(value)
  const bare = read.kind === 'fits' ? findBare(read.value) : null
  return bare === null ? read : broken(recordSentences.bare(bare))
})
export const asHelper: Form<Helper> = formOf(helper)
export const asRuling: Form<Ruling> = formOf(ruling)
export const asAmendment: Form<Amendment> = formOf(amendment)
export const asLogLine: Form<LogLine> = formOf(logLine)

const asLedgerOpen = formOf(ledgerOpen)
const asLedgerChange = formOf(ledgerChange)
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

/** The entries no line has closed, each as it last stood, in the order they were opened. */
export function openEntries(lines: readonly LedgerLine[]): readonly LedgerEntry[] {
  const open = new Map<string, LedgerEntry>()
  for (const line of lines) {
    const { event, ...fields } = line
    const entry = open.get(line.id)
    if (event === 'open') open.set(line.id, fields as LedgerEntry)
    else if (event === 'close') open.delete(line.id)
    else if (entry) open.set(line.id, { ...entry, ...fields, at: entry.at })
  }
  return [...open.values()]
}

// The files a person or Claude writes by hand

const linesOf = (text: string): readonly string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')

/** The names and paths of `private.txt`, one a line. A line that opens with `#` is a comment. */
export function readPrivateNames(text: string): readonly string[] {
  return linesOf(text).filter((line) => !line.startsWith('#'))
}

/**
 * What stands in `byhand.md`, one text for each line, without its hyphen. The form of a line is
 * `- <time> · <operation> · <what was done> · <evidence>`, and one that was written otherwise is given all the same.
 */
export function readByHand(text: string): readonly string[] {
  return linesOf(text).map((line) => line.replace(/^- +/, ''))
}

/** What the first line of `now.md` says, `# <session> · <time>`, or `null` where it has another form. */
export function readCheckpoint(text: string): { readonly session: string; readonly at: string } | null {
  const [, session, at] = /^# (.+) · (\S+)$/.exec(text.split('\n')[0]?.trim() ?? '') ?? []
  return session !== undefined && at !== undefined && new RegExp(timePattern).test(at) ? { session, at } : null
}
