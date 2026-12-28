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
  /** Whether the person was shown the whole report. Without it a later conversation can still show it. */
  readonly isShown?: boolean
  /** The newer release of orchestra that was named with this fault, so that no other fault names it again. */
  readonly newer?: string
}

// In the folder of a work

export interface Work {
  readonly format: 1
  readonly name: string
  readonly kind: 'build' | 'research' | 'question' | 'review' | 'plan'
  readonly workspace: string
  readonly remote: string | null
  readonly pluginVersion: string
  readonly createdAt: string
  /** When the person said yes to the playback. */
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
  /** Each call of `review` that ordered readers, in their order. */
  readonly stages?: readonly SessionStage[]
  /**
   * What the next stage of a work without a plan builds, as it was written down at this session's end. The next session of
   * the work builds it, whichever conversation opens it.
   */
  readonly nextStage?: string
}

export const stages = ['slice', 'whole', 'exercise', 'final'] as const
/** A stage of the review. */
export type Stage = (typeof stages)[number]

/** One call of `review`. Its files lie in `reviewFolder` of `mod/core/paths.ts`. */
export interface SessionStage {
  readonly stage: Stage
  /** Counted over the session and the stage, from 1. */
  readonly number: number
  /** The item its orders are rendered on: the plan's own for a `slice`, else the item of the stage. */
  readonly item: string
  /** What is read, and where the span begins. `null` where the result is in no commit. */
  readonly commit: string | null
  readonly base: string | null
  /** What lies in `tree/`: a worktree, a copy of the result's files, or nothing, as for a slice in its writer's tree. */
  readonly tree: 'worktree' | 'copy' | null
  /** The names of the agents its orders are for. */
  readonly readers: readonly string[]
  /** Those of them that got what another one had named as unread, each with the name of that one. */
  readonly further?: readonly { readonly name: string; readonly of: string }[]
  /** How many readings of a fix were prepared. */
  readonly fixes?: number
  /** When it was closed. */
  readonly endedAt?: string
}

export interface Conversation {
  readonly id: string
  /** The title orchestra last set there, `null` too once the person has given the conversation another. */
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
  /** Each sentence of the request by its number, and each ruling as `ruling <n>`, that is context and asks for nothing. */
  readonly context?: readonly (number | string)[]
}

export const proofKinds = ['test', 'command', 'driven', 'evaluation', 'reading', 'look'] as const
export type ProofKind = (typeof proofKinds)[number]

export interface PlannedRequirement {
  /** `REQ-<n>`. */
  readonly id: string
  readonly statement: string
  /** `sentence <n>` or `ruling <n>`, several set apart by commas, and `derived: <part>` last or alone. */
  readonly source: string
  readonly proof: string
  readonly kind: ProofKind
  /** The ids of the requirements it needs. */
  readonly needs?: readonly string[]
  /** The name of the session that owns it. */
  readonly session?: string
  readonly carried?: {
    readonly holder: string
    readonly ruling: number | null
    /** What `landed` of its item held as it was handed on though it was known not to be met. */
    readonly unmet?: string
  }
  readonly dropped?: { readonly ruling: number }
  /** The id of the amendment that says it is not built. */
  readonly notBuilt?: string
  readonly evidence?: readonly Evidence[]
}

/** What showed once that a requirement holds. */
interface Evidence {
  readonly at: string
  readonly kind: ProofKind
  /** The command or the place. */
  readonly what: string
  /** The exit code or what was read. */
  readonly result: string
  readonly commit: string | null
  /** The item's `landed` as the evidence was taken, `null` where it had none. It counts for that landing alone. */
  readonly landing: string | null
}

/** One piece of work an agent is briefed for. */
export interface PlannedItem {
  /** `S<n>`, by one counter for the work. */
  readonly id: string
  readonly title: string
  /** `brief` refuses an order that changes one outside the workspace and the work's own `design/` and `specs/`. */
  readonly paths: readonly string[]
  /** The ids of its requirements. */
  readonly requirements: readonly string[]
  readonly premises: readonly Premise[]
  /** The commit by which its work landed. Missing until then, and again once that landing was undone. */
  readonly landed?: string
  /** The ids of the items that have to land before it begins. */
  readonly after?: readonly string[]
  /** Why it was given up. */
  readonly dropped?: string
  /** A stage of the review reads through this item, so it is no work of its own. */
  readonly stage?: Stage
  /** A mistake in it could do real harm that nobody would see in time or that could not be undone. `false` says that none could, and missing that nobody said. */
  readonly tier?: 'high' | false
  /** Whether a person sees what it changes. Missing where nobody said. */
  readonly face?: boolean
  /** The names of the flows that run through it. */
  readonly flows?: readonly string[]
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
  /** What it builds, what that buys the person and what it costs, one sentence each. */
  readonly builds?: string
  readonly buys?: string
  readonly costs?: string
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
  readonly rounds?: number
  readonly dispatchedAt?: string
  readonly lastEventAt?: string | null
  /** Its tree, with the `commit` it began at where that is known. */
  readonly created?: readonly JsonValue[]
  /** The name of the agent whose work it takes up, `null` where it follows none. */
  readonly succeeds?: string | null
  /** Whether the program sent it back to call `report` in this round. */
  readonly isSentBack?: boolean
  /** Whether Claude Code compacted its conversation. */
  readonly isCompacted?: boolean
  /** When a landing of its work began the project's steps in its tree. It goes once their files are committed or put back. */
  readonly stepsBegan?: string
  /** The commits `land` made on its branch, by which they are told from the agent's own. */
  readonly landCommits?: readonly string[]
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
 * for `askedAt`, `leaves`, `class`, `item`, `mendedAs` and `ruling`, which `null` takes off.
 */
export interface LedgerChange
  extends Partial<Omit<LedgerEntry, 'id' | 'at' | 'askedAt' | 'leaves' | 'class' | 'item' | 'mendedAs' | 'ruling'>> {
  readonly class?: LedgerEntry['class'] | null
  readonly askedAt?: string | null
  readonly leaves?: string | null
  readonly item?: string | null
  readonly mendedAs?: string | null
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
   * `finding`, `action`, `step`, `upstream`, `question`, `dispatch` for an `Agent` call held back, `message` for a message
   * held back, `claim` for a path an agent writes, or one this release does not know.
   */
  readonly kind: string
  /** With `claim`: the path, from the repository's root. */
  readonly text: string
  /** `coordinator`, `person`, an agent's name or the outside party's. With `claim`: the agent that holds the path. */
  readonly holder: string
  /**
   * What an action waits for: `landed:S<n>` for an item of the plan, `reported:<NAME>`, `slot` for a free place among the
   * agents that run at once, `go-on` for the person to lift a stop, `reset`, `rounds` for their word on another round of
   * fixes, or one this release does not know. With `landed:<NAME>`, an agent's name, `landHold` alone holds a start back.
   */
  readonly trigger?: string
  /** With `dispatch` and `message`: the agent whose start or message is held back, by which the entry is found. */
  readonly agent?: string
  // For a question to the person
  readonly options?: readonly string[]
  readonly recommended?: string
  /** With a finding that was asked: the option by which it stays as it is. */
  readonly leaves?: string
  /** With a question on another round of fixes: the ids of the findings it is about. */
  readonly about?: readonly string[]
  /** With such a question: the calls that were held back for it, each once. */
  readonly calls?: readonly string[]
  readonly note?: string
  /** When it was put to the person. */
  readonly askedAt?: string
  // For a finding
  readonly class?: Finding['class']
  /**
   * Who changed the class: a check with its round, as `S1-CHECK 1`, whoever found it with the place in its later report, as
   * `S1-BUILD 2 F3`, or `coordinator`, which only makes it higher.
   */
  readonly classBy?: string
  readonly harm?: string
  readonly likelihood?: string
  readonly proof?: string
  /** The stage of the review that found it. Missing where no order of `review` did. */
  readonly stage?: Stage
  /** The number of the ruling by which the person lets it stay open. */
  readonly ruling?: number
  readonly requirement?: string
  /** With one that is not important: in which of the repairs before the end it is mended, from 1 to `lastRepair`. */
  readonly repair?: number
  /** The plan's item that mends the finding. Its next landing whose work began after that closes it. */
  readonly item?: string
  /** What the coordinator decided is made there in place of what the finding asks for. */
  readonly mendedAs?: string
  /**
   * Where it came from, as `S1-BUILD 1 F3`, `S1-BUILD 1 REQ-7` or `S1-BUILD 1 B2`: the agent, the round, and the finding,
   * the id or the place in `besides`.
   */
  readonly from?: string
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

/**
 * One deviation from the plan, for every requirement the same reason changes. It belongs to the session whose `start` and
 * `end` enclose its `at`.
 */
export interface Amendment {
  readonly id: string
  readonly at: string
  readonly changes: readonly AmendedRequirement[]
  readonly reason: string
  readonly evidence: string
  readonly decidedBy: string
  /** The number of the ruling, where the person was asked. */
  readonly ruling: number | null
  readonly specificationLines: readonly string[]
  readonly costOfReversal: string
}

interface AmendedRequirement {
  /** Its id. */
  readonly requirement: string
  /** `null` for one that was added. */
  readonly planned: Promised | null
  /** `null` for one that is not built or was dropped. */
  readonly built: Promised | null
  readonly added?: boolean
  readonly notBuilt?: boolean
  readonly dropped?: boolean
}

interface Promised {
  readonly statement: string
  readonly proof: string
}

/** What an agent filed in one round: its `report` call, or the text it ended with where it made none. */
export type Report = GivenReport | UnstructuredReport

interface Filed {
  readonly name: string
  readonly round: number
  readonly at: string
  // The program writes these two from the order or from the message that began the round. No call gives them.
  readonly stage?: Stage
  /** The commit that was read. */
  readonly commit?: string
}

/** The fields of a `report` call, as the agent gave them. A list it left out stands as an empty one. */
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
  /** At the stage `slice`: whether the named evidence of each requirement would fail without the change. */
  readonly evidenceHolds?: readonly { readonly id: string; readonly holds: boolean; readonly reason: string }[]
  /** On the job `check-finding`: a verdict on each entry of the ledger the order names. */
  readonly verdicts?: readonly {
    readonly entry: string
    readonly verdict: 'confirmed' | 'corrected' | 'refuted' | 'not-judged'
    /** The class it should have, where the verdict corrects that. */
    readonly class?: Finding['class']
    readonly proof: string
  }[]
  /** In a round that reads a fix: whether each entry the message names is closed. */
  readonly reread?: readonly { readonly entry: string; readonly state: 'closed' | 'open'; readonly evidence: string }[]
  /** A writer's: the exit code of each check of its item, from the last run on the branch's tip. */
  readonly checks?: readonly { readonly check: string; readonly exitCode: number }[]
  /** At the stages `whole` and `final`: what the order asks to be read and was not, with what is left of it. */
  readonly unread?: readonly { readonly what: string; readonly left: string }[]
}

export interface GivenReport extends Filed, ReportFields {}

/** The text of an agent that ended a second time without the call, filed as it stands. */
export interface UnstructuredReport extends Filed {
  readonly unstructured: string
}

interface Verdict {
  readonly id: string
  readonly verdict: 'met' | 'met-in-part' | 'not-met' | 'built-differently' | 'not-seen'
  readonly evidence: string
}

interface Finding {
  readonly title: string
  readonly class: 'important' | 'minor' | 'optional'
  readonly place: { readonly path: string; readonly symbol: string }
  readonly harm: string
  readonly likelihood: string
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
  'reported',
  'sentBack',
  'ended',
  'messaged',
  'stopped',
  'stopLifted',
  'treeMade',
  'landed',
  'notLanded',
  'undone',
  'discarded',
  'gateRan',
  'changedOutside',
  'swept',
  'ownEdit',
  'heldPrompt',
  'away',
  'judged',
  'noted',
  'ending',
  'counted',
  'toldEnd',
  'weekFull',
  'savings',
  'waste',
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
  /** The name of the agent whose work it is, `null` for a change the coordinator made itself. */
  readonly agent: string | null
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

interface Judged {
  readonly agent: string
  readonly round: number
  readonly verdict: 'accepted' | 'sent-back'
  readonly reason: string | null
}

type Noted = JsonObject & {
  /** Counted over the work. */
  readonly number: number
  readonly note: 'most-important' | 'mishap' | 'rejected' | 'by-hand' | 'unasked'
  readonly text: string
  /** The job a mishap came with, whose later orders of the session then hold its rule. */
  readonly job?: string
  /** The number of the earlier entry it takes the place of. */
  readonly replaces?: number
}

/** What the person said at an end, and the step that asked for it. */
interface EndStepDone {
  readonly step: string
  readonly words: string
}

/**
 * What `estimate` first counted once the plan held work of the session, whether or not it told an end. What the session then
 * really took, divided by it, corrects the next session's count.
 */
interface Counted {
  readonly minutes: number
  /** The agents the level called for, and the items that were still open. */
  readonly agents: number
  readonly parts: number
}

/**
 * What was told beside an end: it no longer holds, it is the least the work can take, it is due any moment, the work pauses at
 * the weekly stop before it, what the work takes of the week was named by then. `noneLeft` is no end: no further agent is planned.
 */
const waysTold = ['gone', 'least', 'anyMoment', 'paused', 'week', 'noneLeft'] as const
type WayTold = (typeof waysTold)[number]

/** What somebody was told of the end, one line for all that was new. The first time told in a session is held against its real end. */
interface ToldEnd {
  /** The moment as it was named. */
  readonly end: string
  /** The parts the plan had then. */
  readonly parts: number
  /** How many agents the plan called for in all, with `noneLeft`. */
  readonly agents?: number
  readonly as: readonly WayTold[]
}

/**
 * Why a reading of the plan for savings became due, with the agents that were planned then. `firstWriter` makes none due:
 * it is what a later growth is counted from.
 */
interface SavingsNoted {
  readonly why: 'plan' | 'grown' | 'typed' | 'firstWriter'
  readonly agents: number
}

/**
 * That the coordinator was told that the work will not fit into the week, with what held then: the person's stop, and whether
 * extra usage was on. It is told again only where one of them has changed.
 */
interface WeekFull {
  readonly stop: number
  readonly hasExtra: boolean
}

/**
 * A sign of waste that was named, so that it is named once: a `job` that takes twice what it took in the session before, or a
 * plan that has `grown`, with the parts it had then. `firstLook` names none: it is what a later growth is counted from.
 */
interface WasteNamed {
  readonly sign: 'dear' | 'grown' | 'firstLook'
  readonly job: string | null
  readonly parts: number
}

/** A landing that was begun and stopped, as at a conflict, so that the agent may be sent a message about it. */
interface NotLanded {
  readonly agent: string
}

/** The fields of the lines that one module writes and another reads again, so that both name them alike. */
interface KindFields {
  readonly heldPrompt: HeldPrompt
  readonly away: AwaySet
  readonly judged: Judged
  readonly noted: Noted
  readonly ending: EndStepDone
  readonly counted: Counted
  readonly toldEnd: ToldEnd
  readonly weekFull: WeekFull
  readonly savings: SavingsNoted
  readonly waste: WasteNamed
  readonly treeMade: TreeMade
  readonly landed: Landed
  readonly notLanded: NotLanded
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

const requirementId: Schema = { type: 'string', pattern: '^REQ-[1-9]\\d*$', description: 'an id such as REQ-7' }
const itemId: Schema = { type: 'string', pattern: '^S[1-9]\\d*$', description: 'an id such as S7' }
const amendmentId: Schema = { type: 'string', pattern: '^AM-[1-9]\\d*$', description: 'an id such as AM-7' }
const ledgerId: Schema = { type: 'string', pattern: '^L-[1-9]\\d*$', description: 'an id such as L-7' }
/** An entry's id, or its name in the list of what ended works left. */
const entryName: Schema = {
  type: 'string',
  pattern: '^(?:[a-z0-9-]+-)?L-[1-9]\\d*$',
  description: 'an id such as L-7, or shop-L-7 for one that the ended work shop left',
}
const findingClass: Schema = { enum: ['important', 'minor', 'optional'] }
const stageName: Schema = { enum: stages }

/** The fields an entry may have beside the ones it always has. */
const besideEntry = {
  trigger: text,
  agent: text,
  options: listOf(text),
  recommended: text,
  leaves: text,
  about: listOf(text),
  calls: listOf(text),
  note: text,
  askedAt: time,
  class: findingClass,
  classBy: text,
  harm: text,
  likelihood: text,
  proof: text,
  stage: stageName,
  ruling: ordinal,
  requirement: requirementId,
  repair: ordinal,
  item: itemId,
  mendedAs: text,
  from: text,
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

const work = object<Work>(
  {
    format: { enum: [1] },
    name: text,
    kind: { enum: ['build', 'research', 'question', 'review', 'plan'] },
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
          stages: listOf(
            object<SessionStage>(
              {
                stage: stageName,
                number: ordinal,
                item: itemId,
                commit: textOrNull,
                base: textOrNull,
                tree: orNull({ enum: ['worktree', 'copy'] }),
                readers: listOf(text),
                further: listOf(object<{ readonly name: string; readonly of: string }>({ name: text, of: text })),
                fixes: { type: 'integer', minimum: 0 },
                endedAt: time,
              },
              ['further', 'fixes', 'endedAt'],
            ),
          ),
          nextStage: text,
        },
        ['isSwitching', 'isBranchOurs', 'beganAt', 'carried', 'sweptAt', 'mayUseCredits', 'stages', 'nextStage'],
      ),
    ),
    away: object<Away>(
      { since: time, told: listOf({ enum: ['waits', 'limit', 'week', 'ended'] }) },
      ['told'],
    ),
  },
  ['away'],
)

const proofKind: Schema = { enum: proofKinds }
const rulingName: Schema = { type: 'string', pattern: '^ruling [1-9]\\d*$', description: 'a ruling such as ruling 7' }

const plan = object<Plan>(
  {
    format: { enum: [1] },
    sessions: listOf(
      object<PlannedSession>(
        {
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
          builds: text,
          buys: text,
          costs: text,
        },
        ['builds', 'buys', 'costs'],
      ),
    ),
    requirements: listOf(
      object<PlannedRequirement>(
        {
          id: requirementId,
          statement: text,
          source: text,
          proof: text,
          kind: proofKind,
          needs: listOf(requirementId),
          session: text,
          carried: object<NonNullable<PlannedRequirement['carried']>>({ holder: text, ruling: orNull(ordinal), unmet: text }, ['unmet']),
          dropped: object<NonNullable<PlannedRequirement['dropped']>>({ ruling: ordinal }),
          notBuilt: amendmentId,
          evidence: listOf(
            object<Evidence>({
              at: time,
              kind: proofKind,
              what: text,
              result: text,
              commit: textOrNull,
              landing: textOrNull,
            }),
          ),
        },
        ['needs', 'session', 'carried', 'dropped', 'notBuilt', 'evidence'],
      ),
    ),
    items: listOf(
      object<PlannedItem>(
        {
          id: itemId,
          title: text,
          paths: listOf(text),
          requirements: listOf(requirementId),
          premises: listOf(object<Premise>({ claim: text, source: text })),
          landed: text,
          after: listOf(itemId),
          dropped: text,
          stage: stageName,
          tier: { enum: ['high', false] },
          face: { type: 'boolean' },
          flows: listOf(text),
        },
        ['landed', 'after', 'dropped', 'stage', 'tier', 'face', 'flows'],
      ),
    ),
    context: listOf({ anyOf: [ordinal, rulingName] }),
  },
  ['requirements', 'items', 'context'],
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
    isSentBack: { type: 'boolean' },
    isCompacted: { type: 'boolean' },
    stepsBegan: time,
    landCommits: listOf(text),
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
    'isSentBack',
    'isCompacted',
    'stepsBegan',
    'landCommits',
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
  judged: object<Judged>({
    agent: text,
    round: ordinal,
    verdict: { enum: ['accepted', 'sent-back'] },
    reason: textOrNull,
  }),
  noted: object<Noted>(
    {
      number: ordinal,
      note: { enum: ['most-important', 'mishap', 'rejected', 'by-hand', 'unasked'] },
      text,
      job: text,
      replaces: ordinal,
    },
    ['job', 'replaces'],
  ),
  ending: object<EndStepDone>({ step: text, words: text }),
  counted: object<Counted>({
    minutes: { type: 'integer', minimum: 0 },
    agents: { type: 'integer', minimum: 0 },
    parts: { type: 'integer', minimum: 0 },
  }),
  toldEnd: object<ToldEnd>(
    {
      ...{ end: time, parts: { type: 'integer', minimum: 0 }, agents: { type: 'integer', minimum: 0 } },
      as: listOf({ enum: waysTold }),
    },
    ['agents'],
  ),
  weekFull: object<WeekFull>({
    stop: { type: 'integer', minimum: 0 },
    hasExtra: { type: 'boolean' },
  }),
  savings: object<SavingsNoted>({
    why: { enum: ['plan', 'grown', 'typed', 'firstWriter'] },
    agents: { type: 'integer', minimum: 0 },
  }),
  waste: object<WasteNamed>({
    sign: { enum: ['dear', 'grown', 'firstLook'] },
    job: textOrNull,
    parts: { type: 'integer', minimum: 0 },
  }),
  treeMade: object<TreeMade>({
    agentId: text,
    path: text,
    branch: text,
    commit: textOrNull,
    isOurs: { type: 'boolean' },
  }),
  notLanded: object<NotLanded>({ agent: text }),
  landed: object<Landed>({
    agent: textOrNull,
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
  changedOutside: object<ChangedOutside>({ paths: listOf(text), agents: listOf(text) }),
  ownEdit: object<OwnEdit>({ path: text }),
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

const promised = orNull(object<Promised>({ statement: text, proof: text }))
const amendment = object<Amendment>({
  id: amendmentId,
  at: time,
  changes: listOf(
    object<AmendedRequirement>(
      {
        requirement: requirementId,
        planned: promised,
        built: promised,
        added: { type: 'boolean' },
        notBuilt: { type: 'boolean' },
        dropped: { type: 'boolean' },
      },
      ['added', 'notBuilt', 'dropped'],
    ),
  ),
  reason: text,
  evidence: text,
  decidedBy: text,
  ruling: orNull(ordinal),
  specificationLines: listOf(text),
  costOfReversal: text,
})

const filed = { name: text, round: ordinal, at: time, stage: stageName, commit: text }

/** One list of the fields of a `report` call, from which the tool's schema is built too. */
export const reportFields = {
  status: { enum: ['done', 'done-with-concerns', 'needs-answer'] },
  summary: text,
  done: listOf(object<ReportFields['done'][number]>({ what: text, evidence: text })),
  requirements: listOf(
    object<Verdict>({
      id: requirementId,
      verdict: { enum: ['met', 'met-in-part', 'not-met', 'built-differently', 'not-seen'] },
      evidence: text,
    }),
  ),
  findings: listOf(
    object<Finding>(
      {
        title: text,
        class: findingClass,
        place: object<Finding['place']>({ path: text, symbol: text }),
        harm: text,
        likelihood: text,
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
  evidenceHolds: listOf(
    object<NonNullable<ReportFields['evidenceHolds']>[number]>({
      id: requirementId,
      holds: { type: 'boolean' },
      reason: text,
    }),
  ),
  verdicts: listOf(
    object<NonNullable<ReportFields['verdicts']>[number]>(
      {
        entry: entryName,
        verdict: { enum: ['confirmed', 'corrected', 'refuted', 'not-judged'] },
        class: findingClass,
        proof: text,
      },
      ['class'],
    ),
  ),
  reread: listOf(
    object<NonNullable<ReportFields['reread']>[number]>({
      entry: ledgerId,
      state: { enum: ['closed', 'open'] },
      evidence: text,
    }),
  ),
  checks: listOf(
    object<NonNullable<ReportFields['checks']>[number]>({ check: text, exitCode: { type: 'integer' } }),
  ),
  unread: listOf(object<NonNullable<ReportFields['unread']>[number]>({ what: text, left: text })),
} satisfies Readonly<Record<keyof ReportFields, Schema>>

const givenReport = object<GivenReport>({ ...filed, ...reportFields }, [
  'stage',
  'commit',
  'notTested',
  'riskiestLine',
  'evidenceHolds',
  'verdicts',
  'reread',
  'checks',
  'unread',
])
const unstructuredReport = object<UnstructuredReport>({ ...filed, unstructured: text }, ['stage', 'commit'])

/** The schema of each file, or of each line of it, by its name in `files.ts`, so that a check can hold a page to them. */
export const fileSchemas: Readonly<Record<string, Schema>> = {
  'policies/<id>.json': policy,
  'written/<id>.json': writtenThing,
  'waiting/<workspace>/<work>-<id>.json': waitingEntry,
  'held/<workspace>.json': held,
  'started/<agentId>.json': started,
  'issues/<signature>.json': issue,
  '<work>/work.json': work,
  '<work>/plan.json': plan,
  '<work>/rulings.jsonl': ruling,
  '<work>/amendments.jsonl': amendment,
  '<work>/asked/<page>.json': asked,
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
export const asAsked: Form<Asked> = versioned(formOf(asked))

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
const emptied = ['askedAt', 'leaves', 'class', 'item', 'mendedAs', 'ruling'] as const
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

const asGivenReport = formOf(givenReport)
const asUnstructuredReport = formOf(unstructuredReport)

/** Looks for `unstructured` first, so that what else does not fit is named for that form alone. */
export const asReport: Form<Report> = (value) => {
  const isUnstructured = isObject(value) && value.unstructured !== undefined && value.unstructured !== null
  return isUnstructured ? asUnstructuredReport(value) : asGivenReport(value)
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
