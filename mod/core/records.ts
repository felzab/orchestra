// The forms of orchestra's files. The page docs/state.md describes every one.
//
// Each file has its interface here and, below, one schema. The compiler holds the names of a schema's fields to those of
// its interface, but for `LogLine`, which takes any name beside those of its kind. The kinds, and which field may be empty,
// are held by the full values in tests/records.test.ts.
//
// An empty field may stand in a file as `null` or be missing. A reader gets it in one way alone: as `null` where the
// interface has the field always, and as missing where it has it with a `?`.
import { recordSentences } from '../text/records.ts'
import type { FaultReport } from './fault.ts'
import { findMisfit, typesOf } from './json-schema.ts'
import type { Form, JsonObject, JsonValue, Read, Schema } from './types.ts'

// Beside the works

/** A stored yes, which the program itself reads later. */
export interface Policy {
  readonly id: string
  /** The person's own words. */
  readonly words: string
  readonly question: string | null
  readonly argument: string | null
  readonly work: string
  readonly at: string
  /** With a yes to a command of the project's file: the folder it runs for, as `workspace` of `work.json` spells it. */
  readonly workspace?: string
  /** With such a yes: the SHA-256 of the command's text, in hex, so that a changed command is shown once more. */
  readonly digest?: string
}

export const writtenKinds = [
  'excludeLine',
  'git',
  'gitConfig',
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

/**
 * Which work one of orchestra's agents belongs to, by Claude Code's id of it, in `started/`. No source of Claude Code's
 * says so, and the conversation's own work changes with a switch of works in the folder or a clear.
 */
export interface Started {
  readonly work: string
  /** Its name, by which its record and its order stand in the work. */
  readonly name: string
  /** As the `Agent` call named it, such as `orchestra:writer`. */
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
  readonly capabilities: Readonly<Record<'git' | 'remote' | 'publish' | 'browser' | 'gh', boolean | null>>
  readonly pluginVersion: string
  readonly createdAt: string
  /** When the person said yes to the playback. */
  readonly confirmed: string | null
  readonly sentOn: SentOn | null
  readonly end: { readonly at: string; readonly how: 'done' | 'stopped' } | null
  readonly sessions: readonly Session[]
}

/** Orchestra itself sent the person to a new conversation, which therefore takes the folder without a question. */
export interface SentOn {
  readonly reason: 'git' | 'outerRepository'
  readonly at: string
}

export interface Session {
  readonly number: number
  readonly name: string
  readonly branch: string | null
  readonly base: string | null
  readonly conversations: readonly Conversation[]
  readonly start: string
  readonly end: string | null
  readonly way: 'small' | 'full'
  readonly wayReason: string | null
  /** `null` for "not counted". */
  readonly changedLinesAtOpen: number | null
  /** When the person stopped the session's agents, and `null` where nothing is stopped or the person went on since. */
  readonly stoppedAt: string | null
  /**
   * Whether the stop that stands is `/orchestra:switch`, which lets the agents finish before a change of account, so that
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
  /** Each requirement once. Missing in a plan that has none yet. */
  readonly requirements?: readonly PlannedRequirement[]
  /** Missing in a plan that has none yet. */
  readonly items?: readonly PlannedItem[]
}

interface PlannedRequirement {
  /** `REQ-<n>`. */
  readonly id: string
  readonly statement: string
  readonly source: string
  readonly proof: string
}

/** One piece of work an agent is briefed for. */
export interface PlannedItem {
  /** `S<n>`, by one counter for the work. */
  readonly id: string
  readonly title: string
  /** Each relative to the workspace, or absolute under the work's own `design/` or `specs/`. */
  readonly paths: readonly string[]
  /** The ids of its requirements. */
  readonly requirements: readonly string[]
  readonly premises: readonly Premise[]
  readonly expectedChangedLines?: number
  /** The commit by which its work landed. Missing until then, and again once that landing was undone. */
  readonly landed?: string
}

interface Premise {
  readonly claim: string
  readonly source: string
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
  /** As the agent's first `turn.step` carries it: a word such as `high`, or a number. */
  readonly effort?: string | number
  readonly tree?: string | null
  readonly branch?: string | null
  readonly tip?: string | null
  readonly rounds?: number
  readonly dispatchedAt?: string
  readonly lastEventAt?: string | null
  /** The things made for it, each written down before it is made. A tree's entry holds the `commit` it began at. */
  readonly created?: readonly JsonValue[]
  /** The name of the agent whose work it takes up, `null` where it follows none. */
  readonly succeeds?: string | null
  /** Whether the program sent it back to call `report` in this round. */
  readonly isSentBack?: boolean
  /** When a landing of its work began the project's steps in its tree. It goes once their files are committed or put back. */
  readonly stepsBegan?: string
  /** The commits `land` made on its branch, by which they are told from the agent's own. */
  readonly landCommits?: readonly string[]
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
  /** Its size in bytes and its time of change in milliseconds, as `$.fs.stat` gives both. */
  readonly size: number
  readonly mtimeMs: number
}

/** One line of the ledger. `id` is `L-<n>` by one counter for the work. */
export type LedgerLine = LedgerOpen | LedgerChange | LedgerClose

export interface LedgerOpen extends LedgerEntry {
  readonly event: 'open'
}

/** Gives the changed fields of an entry beside its own. An empty one changes nothing, so no change takes a trigger out. */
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
  /**
   * `finding`, `action`, `step`, `upstream`, `question`, `dispatch` for an `Agent` call held back, `message` for a message
   * held back, `claim` for a path an agent writes, or one this release does not know.
   */
  readonly kind: string
  /** With `claim`: the path, from the repository's root. */
  readonly text: string
  /** `coordinator`, `person`, an agent's name or the outside party's. With `claim`: the agent that holds the path. */
  readonly holder: string
  /**
   * What an action waits for: `landed:<NAME>`, `reported:<NAME>`, `slot` for a free place among the agents that run at
   * once, `go-on` for the person to lift a stop, `reset`, or one this release does not know.
   */
  readonly trigger?: string
  /** With `dispatch` and `message`: the agent whose start or message is held back, by which the entry is found. */
  readonly agent?: string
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

/** What an agent filed in one round: its `report` call, or the text it ended with where it made none. */
export type Report = GivenReport | UnstructuredReport

interface Filed {
  readonly name: string
  readonly round: number
  readonly at: string
}

/** The fields of a `report` call, as the agent gave them. A list with nothing in it is given empty. */
interface ReportFields {
  readonly status: 'done' | 'done-with-concerns' | 'needs-answer'
  /** At most 1,500 bytes. */
  readonly summary: string
  readonly done: readonly { readonly what: string; readonly evidence: string }[]
  /** One verdict for each requirement id of the order. */
  readonly requirements: readonly Verdict[]
  readonly findings: readonly Finding[]
  readonly questions: readonly string[]
  readonly notVerified: readonly string[]
  readonly wrongInBrief: readonly string[]
  /** What it met beside its task. */
  readonly besides: readonly string[]
  /** A writer's alone. */
  readonly notTested?: readonly string[]
  /** A writer's alone. */
  readonly riskiestLine?: string
}

export interface GivenReport extends Filed, ReportFields {}

/** The text of an agent that ended a second time without the call, filed as it stands. */
export interface UnstructuredReport extends Filed {
  readonly unstructured: string
  /** Every requirement id of its order, since it named none. */
  readonly notNamed: readonly string[]
}

interface Verdict {
  readonly id: string
  readonly verdict: 'met' | 'met-in-part' | 'not-met' | 'built-differently'
  readonly evidence: string
  /** `null` where it was met. */
  readonly reason: string | null
}

interface Finding {
  readonly title: string
  readonly class: 'important' | 'minor' | 'optional'
  /** Whether nothing fails or shows where it bites. */
  readonly silent: boolean
  readonly origin: 'this-change' | 'earlier'
  readonly place: { readonly path: string; readonly symbol: string }
  readonly harm: string
  readonly likelihood: string
  /** The checklist item that found it, where one did. */
  readonly checklist: string | null
  /** The smallest repair. */
  readonly repair: string
  /** A command or a quoted passage, and `null` where it is marked `unproven`. */
  readonly proof: string | null
  readonly unproven?: boolean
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
  'unchecked',
  'refused',
  'fault',
  'usage',
  'briefed',
  'dispatched',
  'heldBack',
  'reported',
  'sentBack',
  'ended',
  'messaged',
  'stopped',
  'stopLifted',
  'treeMade',
  'landed',
  'undone',
  'discarded',
  'gateRan',
  'changedOutside',
  'swept',
  'ownEdit',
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

interface Landed {
  /** The name of the agent whose work it is. */
  readonly agent: string
  /** The landing's own commit, by which `undone` names it. */
  readonly commit: string
  /** The id of the plan's item, `null` where the plan has none. */
  readonly item: string | null
  /** Each path it changed, from the repository's root, those the project's steps changed among them. */
  readonly paths: readonly string[]
  readonly steps: readonly { readonly command: string; readonly exitCode: number }[]
}

interface TakenBack {
  /**
   * The commit that was taken back: the `commit` of a line `landed` or, where an undo was undone, the `revert` of an
   * earlier line `undone`. The paths, the agent and the item stand on the line `landed` this leads to.
   */
  readonly landing: string
  /** The commit that takes it back. */
  readonly revert: string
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
  /** Each command that ran. One that was not allowed to run stands in no line. */
  readonly commands: readonly {
    readonly command: string
    /** `null` where the command was ended before it gave one. */
    readonly exitCode: number | null
    readonly seconds: number
    /** The path of the file its output went into. */
    readonly output: string
  }[]
}

interface ChangedOutside {
  /** Each file that changed, by its whole path. */
  readonly paths: readonly string[]
  /** The names of the agents that worked meanwhile. None of them need have changed anything. */
  readonly agents: readonly string[]
}

interface OwnEdit {
  /** The file the coordinator is about to change itself, by its whole path. */
  readonly path: string
}

/** The fields of the lines that one module writes and another reads again, so that both name them alike. */
interface KindFields {
  readonly treeMade: TreeMade
  readonly landed: Landed
  readonly undone: TakenBack
  readonly discarded: Discarded
  readonly gateRan: GateRan
  readonly changedOutside: ChangedOutside
  readonly ownEdit: OwnEdit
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

const policy = object<Policy>(
  {
    id: text,
    words: text,
    question: textOrNull,
    argument: textOrNull,
    work: text,
    at: time,
    workspace: text,
    digest: text,
  },
  ['workspace', 'digest'],
)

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
const entryFields = { id: ledgerId, at: time, kind: text, text, holder: text, trigger: text, agent: text }

const waitingEntry = object<WaitingEntry>({ ...entryFields, work: text, movedAt: time }, ['trigger', 'agent'])

const held = object<Held>({ conversation: text, title: textOrNull, work: text })

const started = object<Started>({ work: text, name: text, type: text, session: text, conversation: text })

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

const isThere = orNull({ type: 'boolean' })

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
  }),
  pluginVersion: text,
  createdAt: time,
  confirmed: timeOrNull,
  sentOn: orNull(object<SentOn>({ reason: { enum: ['git', 'outerRepository'] }, at: time })),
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
        way: { enum: ['small', 'full'] },
        wayReason: textOrNull,
        changedLinesAtOpen: orNull({ type: 'integer', minimum: 0 }),
        stoppedAt: timeOrNull,
        isSwitching: { type: 'boolean' },
        isBranchOurs: { type: 'boolean' },
        beganAt: text,
        carried: listOf(text),
        sweptAt: time,
      },
      ['isSwitching', 'isBranchOurs', 'beganAt', 'carried', 'sweptAt'],
    ),
  ),
})

const requirementId: Schema = { type: 'string', pattern: '^REQ-[1-9]\\d*$', description: 'an id such as REQ-7' }

const plan = object<Plan>(
  {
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
    requirements: listOf(object<PlannedRequirement>({ id: requirementId, statement: text, source: text, proof: text })),
    items: listOf(
      object<PlannedItem>(
        {
          id: { type: 'string', pattern: '^S[1-9]\\d*$', description: 'an id such as S7' },
          title: text,
          paths: listOf(text),
          requirements: listOf(requirementId),
          premises: listOf(object<Premise>({ claim: text, source: text })),
          expectedChangedLines: { type: 'integer', minimum: 0 },
          landed: text,
        },
        ['expectedChangedLines', 'landed'],
      ),
    ),
  },
  ['requirements', 'items'],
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
    tip: text,
    rounds: { type: 'integer', minimum: 0 },
    dispatchedAt: time,
    lastEventAt: time,
    created: { type: 'array' },
    succeeds: text,
    isSentBack: { type: 'boolean' },
    stepsBegan: time,
    landCommits: listOf(text),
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
    'succeeds',
    'isSentBack',
    'stepsBegan',
    'landCommits',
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
const ledgerOpen = object<LedgerOpen>({ ...entryFields, event: { enum: ['open'] } }, ['trigger', 'agent'])
const ledgerChange = object<LedgerChange>({ ...entryFields, event: { enum: ['change'] } }, [
  'kind',
  'text',
  'holder',
  'trigger',
  'agent',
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
  treeMade: object<TreeMade>({
    agentId: text,
    path: text,
    branch: text,
    commit: textOrNull,
    isOurs: { type: 'boolean' },
  }),
  landed: object<Landed>({
    agent: text,
    commit: text,
    item: textOrNull,
    paths: listOf(text),
    steps: listOf(object<Landed['steps'][number]>({ command: text, exitCode: { type: 'integer' } })),
  }),
  undone: object<TakenBack>({ landing: text, revert: text }),
  discarded: object<Discarded>({
    agent: text,
    branches: listOf(object<Discarded['branches'][number]>({ branch: text, tip: text })),
    reason: text,
  }),
  gateRan: object<GateRan>({
    commit: text,
    commands: listOf(
      object<GateRan['commands'][number]>({
        command: text,
        exitCode: orNull({ type: 'integer' }),
        seconds: { type: 'number' },
        output: text,
      }),
    ),
  }),
  changedOutside: object<ChangedOutside>({ paths: listOf(text), agents: listOf(text) }),
  ownEdit: object<OwnEdit>({ path: text }),
}

const ruling = object<Ruling>({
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

const filed = { name: text, round: ordinal, at: time }

/** One list of the fields of a `report` call, from which the tool's schema is built too. */
export const reportFields = {
  status: { enum: ['done', 'done-with-concerns', 'needs-answer'] },
  summary: text,
  done: listOf(object<ReportFields['done'][number]>({ what: text, evidence: text })),
  requirements: listOf(
    object<Verdict>({
      id: requirementId,
      verdict: { enum: ['met', 'met-in-part', 'not-met', 'built-differently'] },
      evidence: text,
      reason: textOrNull,
    }),
  ),
  findings: listOf(
    object<Finding>(
      {
        title: text,
        class: { enum: ['important', 'minor', 'optional'] },
        silent: { type: 'boolean' },
        origin: { enum: ['this-change', 'earlier'] },
        place: object<Finding['place']>({ path: text, symbol: text }),
        harm: text,
        likelihood: text,
        checklist: textOrNull,
        repair: text,
        proof: textOrNull,
        unproven: { type: 'boolean' },
      },
      ['unproven'],
    ),
  ),
  questions: listOf(text),
  notVerified: listOf(text),
  wrongInBrief: listOf(text),
  besides: listOf(text),
  notTested: listOf(text),
  riskiestLine: text,
} satisfies Readonly<Record<keyof ReportFields, Schema>>

const givenReport = object<GivenReport>({ ...filed, ...reportFields }, ['notTested', 'riskiestLine'])
const unstructuredReport = object<UnstructuredReport>({ ...filed, unstructured: text, notNamed: listOf(requirementId) })

/** The schema of each file, or of each line of it, by its name in `files.ts`, so that a check can hold a page to them. */
export const fileSchemas: Readonly<Record<string, Schema>> = {
  'policies/<id>.json': policy,
  'written/<id>.json': writtenThing,
  'waiting/<workspace>/<work>-<id>.json': waitingEntry,
  'held/<workspace>.json': held,
  'started/<agentId>.json': started,
  'issues/<signature>.json': issue,
  'issues/<id>.json': issueDraft,
  '<work>/work.json': work,
  '<work>/plan.json': plan,
  '<work>/rulings.jsonl': ruling,
  '<work>/amendments.jsonl': amendment,
  '<work>/log/<k>.jsonl': logLine,
  '<work>/ledger/<k>.jsonl': { anyOf: [ledgerOpen, ledgerChange, ledgerClose] },
  '<work>/agents/<NAME>.json': helper,
  '<work>/reports/<NAME>.<round>.json': { anyOf: [givenReport, unstructuredReport] },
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
export const asWrittenThing: Form<WrittenThing> = formOf(writtenThing)
export const asWaitingEntry: Form<WaitingEntry> = formOf(waitingEntry)
export const asHeld: Form<Held> = formOf(held)
export const asStarted: Form<Started> = formOf(started)
export const asIssue: Form<Issue> = formOf(issue)
export const asIssueDraft: Form<IssueDraft> = formOf(issueDraft)
export const asWork: Form<Work> = versioned(formOf(work))
export const asPlan: Form<Plan> = versioned((value) => {
  const read = asFilledPlan(value)
  const bare = read.kind === 'fits' ? findBare(read.value) : null
  return bare === null ? read : broken(recordSentences.bare(bare))
})
export const asHelper: Form<Helper> = formOf(helper)
export const asLeftBySetUp: Form<LeftBySetUp> = formOf(leftBySetUp)
export const asRuling: Form<Ruling> = formOf(ruling)
export const asAmendment: Form<Amendment> = formOf(amendment)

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

const asGivenReport = formOf(givenReport)
const asUnstructuredReport = formOf(unstructuredReport)

/** Looks for `unstructured` first, so that what else does not fit is named for that form alone. */
export const asReport: Form<Report> = (value) => {
  const isUnstructured = isObject(value) && value.unstructured !== undefined && value.unstructured !== null
  return isUnstructured ? asUnstructuredReport(value) : asGivenReport(value)
}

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
    else if (event === 'change' && entry) open.set(line.id, { ...entry, ...fields, at: entry.at })
    if (event === 'open') given.add(line.id)
  }
  return [...open.values()]
}

/**
 * The id after the highest that any line holds, so that one is never given twice. It counts in `BigInt`, since a number
 * typed by hand can pass what a `Number` holds exactly, and the id's pattern lets each one parse.
 */
export function nextEntryId(lines: readonly LedgerLine[]): string {
  const highest = lines.reduce((most, { id }) => {
    const number = BigInt(id.slice('L-'.length))
    return number > most ? number : most
  }, 0n)
  return `L-${String(highest + 1n)}`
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
