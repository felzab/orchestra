// The words the modules of the mod agree on. Types alone: nothing here runs.
//
// Claude Code reads which of its calls a mod makes by following `$`, and refuses a mod where it loses sight of it. `$` is
// passed to a `function` declared in a file of the mod's own and imported by its name. It never stands in an object, in a
// rest parameter or in a call through `import * as`, and never goes to a constant that holds a function or to a function
// taken out of a list. So no type here holds it: it is the first parameter of each function that needs it, and a list
// whose entries need it is built by a function that takes it, each entry closing over it.
import type { History } from './folder.ts'
import type { ReaderPlan } from './readers.ts'
import type { Helper, LedgerEntry, LogLine, Plan, PlannedItem, PlannedSession, Session, Stage, Work } from './records.ts'

export type JsonValue = string | number | boolean | null | readonly JsonValue[] | JsonObject
export interface JsonObject {
  readonly [key: string]: JsonValue
}

/**
 * A form reads a value that came from a file or a caller. It says in words what does not fit, and throws nothing. What
 * fits keeps every field the form does not know, at every depth. A file may leave out a field that may be `null`, and
 * the form then gives it as `null`.
 */
export type Form<T> = (value: JsonValue) => Read<T>
export type Read<T> =
  | { readonly kind: 'fits'; readonly value: T }
  /** `newer`: a later orchestra wrote it, and `reason` names that version. */
  | { readonly kind: 'misfit'; readonly cause: 'broken' | 'newer'; readonly reason: string }

// An operation and a call of it

/** An agent has its id on the event and the coordinator has none. What is typed comes from the person or a script. */
export type Caller = 'coordinator' | 'agent' | 'person'

/** What a call changes. Whether it may run beside another conversation is decided from this alone. */
export type Touch = 'nothing' | "the person's values" | 'outside the work' | 'the work'

/** The part of JSON Schema the program reads. */
export interface Schema {
  readonly type?: SchemaType | readonly SchemaType[]
  readonly description?: string
  readonly enum?: readonly JsonValue[]
  readonly default?: JsonValue
  readonly pattern?: string
  readonly minLength?: number
  readonly minimum?: number
  readonly maximum?: number
  readonly minItems?: number
  readonly items?: Schema
  readonly properties?: Readonly<Record<string, Schema>>
  readonly required?: readonly string[]
  readonly additionalProperties?: boolean
  readonly anyOf?: readonly Schema[]
}
export type SchemaType = 'string' | 'integer' | 'number' | 'boolean' | 'object' | 'array' | 'null'

/** An operation's fields. A field it does not name is refused, so a misspelt one never passes unseen. */
export interface InputSchema extends Schema {
  readonly type: 'object'
  readonly properties: Readonly<Record<string, Schema>>
  readonly additionalProperties: false
}

export interface Operation {
  /** The one name of the operation, its tool and its typed form: one or two lower-case words in kebab-case. */
  readonly name: string
  readonly summary: string
  readonly input: InputSchema
  /**
   * What is wrong with the fields and the schema cannot say, such as two that exclude each other, or `null`. It is a
   * clause in lower case without a full stop. It is asked right after the schema, before anybody's folder is taken.
   */
  readonly findMisfit?: (input: JsonObject) => string | null
  /**
   * Whether the handler itself names every field at fault, those the schema names among them, in one answer. The
   * dispatch then neither walks the schema nor asks `findMisfit`, so that a call wrong in both ways is told once. So only
   * an operation that takes no folder may set it, since nobody has looked at the fields when the folder is taken.
   */
  readonly namesMisfits?: true
  /** Who may call it. The person may also call everything the coordinator may. `mayCall` says what a script may. */
  readonly callers: readonly Caller[]
  readonly changes: Touch | ((input: JsonObject) => Touch)
  readonly handler: (call: Call) => Promise<Outcome | Passable>
  /** The steps that do the work without the program, one entry a step. */
  readonly byHand: readonly string[]
}

/** What each handler of an event hands down, and with it each function that reads or writes. */
export interface Scope {
  readonly place: Place
  /** Aborted when Claude Code has given up on the handler. Look at it after each wait, before a write. */
  readonly signal: AbortSignal
  readonly patience: Patience
  /**
   * Asked before each write into the folder of a work and each new try of one. `null` lets it go on; anything else is
   * what the write then answers. The store asks it by the path, so a fault, a value of the person's and the file in
   * `held/` are written by whoever may call for them.
   */
  readonly whatBars: () => Promise<Written | null>
}

/** What is left of the time one handler may spend waiting for files other programs hold. At 0 a step is tried once. */
interface Patience {
  msLeft: number
}

/** One call, after its fields were checked against the schema. */
export interface Call extends Scope {
  readonly input: JsonObject
  readonly caller: Caller
  readonly agentId: string | null
  /** The `kind` of Claude Code's `PromptOrigin`, or `null` for a tool call, which carries none. */
  readonly origin: string | null
  /** Whether it counts as typed by the person. */
  readonly isTyped: boolean
  /** What stands in front of the answer however the call ends, as where the folder has changed hands and a step then breaks. */
  readonly notes: string[]
}

/** Where a conversation stands. */
export interface Place {
  readonly conversation: string
  /** The path the conversation runs in, in the one spelling `mod/io/workspace.ts` gives. */
  readonly workspace: string
  /** The name that path has in a file's name. */
  readonly workspaceKey: string
  readonly roots: Roots
}

export interface Roots {
  /** `<data root>/orchestra`, with forward slashes. */
  readonly data: string
  /** `<cache root>/orchestra`, with forward slashes. */
  readonly cache: string
  /** The variables that held no absolute path and so count as not set. */
  readonly passedOver: readonly string[]
}

/**
 * What the handler of an event is handed where it goes on by itself: the signal of its event, the time it has, the way to
 * tell `guard` its scope, and the rest of the chain, which it calls once, with the event as it is or changed.
 */
export interface GoingOn<E, R> {
  readonly signal: AbortSignal
  readonly budget: { readonly remainingMs: number }
  readonly know: (scope: Scope) => void
  readonly goOn: (e: E) => Promise<R>
}

/** What a handler answers. Wrong fields reach one only where the operation `namesMisfits`. */
export type Outcome =
  | { readonly kind: 'ran'; readonly text: string }
  /** It did its work and the answer is no, as where a step of `doctor` did not pass. */
  | { readonly kind: 'failed'; readonly text: string }
  /** The handler has stopped, so nothing can pass it. A refusal that `override` may pass is `Passable`. */
  | { readonly kind: 'refused'; readonly refusal: Refusal & { readonly isPassable: false } }

/**
 * A refusal of the handler's own that `override` or `unchecked` may pass, given once it has read the call's state and
 * judged it, with nothing written yet. Where the dispatch passes it, `goOn` does the rest of the work from that same read,
 * so what was judged is what is written.
 */
export interface Passable {
  readonly kind: 'refused'
  readonly refusal: Refusal & { readonly isPassable: true }
  /** The other refusals of the same read that may be passed, which a pass passes with it. */
  readonly others: readonly Refusal[]
  /** The name of the work whose state was judged, which decides the pass and holds its line. */
  readonly work: string
  readonly goOn: () => Promise<Outcome>
}

/** A refusal by rule. It is no fault. The registry words it for the one who called. */
export interface Refusal {
  /** One sentence for anybody, which names neither a switch nor a caller. */
  readonly reason: string
  /** What the person types in place of the call, or `null`. */
  readonly instead: string | null
  /** Whether `override` passes it once and `unchecked` makes a log line of it. */
  readonly isPassable: boolean
}

/** What a typed command or a tool gives back. */
export interface Answer {
  readonly text: string
  /** 0 the operation ran, 1 it was refused or failed, 2 the call was malformed. */
  readonly exitCode: 0 | 1 | 2
}

/**
 * What a phase of a longer operation came to: the next one goes on with what it gave, or the operation ends here with this
 * text. `said` holds the sentences for the operation's answer, in their order.
 */
export type Phase<T = object> =
  ({ readonly kind: 'goes'; readonly said: readonly string[] } & T) | { readonly kind: 'stops'; readonly text: string }

// An agent's tree

/** The git worktree of one agent. */
export interface AgentTree {
  /** Claude Code's id of the agent, which its folder and its branch bear. */
  readonly agentId: string
  readonly path: string
  readonly branch: string
  /** The commit it began at, `null` where nobody noted one. */
  readonly commit: string | null
  /** Whether orchestra made it, as the log's line `treeMade` holds it. Missing where Claude Code did. */
  readonly isOurs?: boolean
}

/** What is known of an agent whose tree is asked for. */
export interface AskedTree {
  readonly agentId: string
  /** The main checkout, under which the tree lies. */
  readonly root: string
  /** The work's folder, whose log names a tree from before its set-up on. */
  readonly folder: string
}

/**
 * Whether a command of the project's file may run: the person allowed it as it stands, or said no to it in this
 * conversation, or there is no yes and no no: nobody could be asked, the call may not ask, the dialog was closed or answered
 * in other words, or the wait ran out.
 */
export type Approval = 'allowed' | 'refused' | 'unasked'

/**
 * What the start of an agent asks of the modules that keep its tree, its paths and the changes made while it works. Built
 * by a function that takes `$`, each entry closing over it.
 */
export interface StartSteps {
  /** Puts the command of the tree's set-up to the person, before the agent's record is made. */
  readonly mayRun: (scope: Scope, command: string) => Promise<Approval>
  readonly treeOf: (asked: AskedTree) => Promise<AgentTree>
  readonly takeClaims: (
    scope: Scope,
    agent: { readonly work: string; readonly name: string; readonly succeeds: string },
  ) => Promise<void>
  /**
   * A sentence for the reply to the dispatch, or `null`. It is asked of each agent a live session starts, whether or not it
   * got a tree.
   */
  readonly setUpNote: (agentId: string) => Promise<string | null>
  readonly noteListing: (scope: Scope, agentId: string) => Promise<void>
}

// Lists a later session adds a line to. An entry's place in its list is its place in the order.

/** A part of what `status` prints or of the view `begin` answers with. */
export interface Section {
  readonly name: string
  /** Gives its lines, or none where it has nothing to say. */
  readonly lines: (call: Call) => Promise<readonly string[]>
}

/**
 * Asked before an operation's handler runs, once the fields, the caller and the folder are settled. Every hold is asked,
 * and a refusal that nobody can pass counts before the others. What is asked before an agent is dispatched is another
 * list. A hold judges nothing the handler reads again, since that may change before the handler writes: a reason drawn
 * from the operation's own state comes from its handler, as a `Passable` refusal.
 */
export interface Hold {
  readonly name: string
  readonly ask: (operation: Operation, call: Call) => Promise<Refusal | null>
}

/** What a part of an order is asked with. */
export interface OrderFacts {
  readonly item: PlannedItem
  /** The name of the job's page, such as `build`. */
  readonly job: string
  readonly session: Session
  /** What a stage of the review adds. Missing in every order that `review` did not write. */
  readonly reading?: ReadingFacts
  /**
   * The call's fields, with `notes` and `paths` as the order holds them: each with its secrets taken out, and each
   * absolute path spelled.
   */
  readonly input: JsonObject
  /** The work's folder. */
  readonly folder: string
  /** The call's, by which an entry reads a setting or the project's folder. */
  readonly scope: Scope
  /** The open findings the order is for. */
  readonly findings?: readonly LedgerEntry[]
}

/** What `review` knows of the reading an order is for. */
export interface ReadingFacts {
  readonly stage: Stage
  readonly number: number
  readonly commit: string | null
  /** The stage's folder, and the tree to read: the stage's own or the writer's. */
  readonly folder: string
  readonly tree: string | null
  /** The paths that are read, by which its checklists and its guide pages are chosen. */
  readonly paths: readonly string[]
  readonly reader: ReaderPlan
}

/** Lines that every order meeting its condition holds. */
export interface BriefPart {
  readonly name: string
  readonly applies: (facts: OrderFacts) => boolean | Promise<boolean>
  readonly text: (facts: OrderFacts) => Promise<string>
}

/**
 * A reason for which `brief` refuses an order and writes no file. An entry that reads a file or a setting is built by a
 * function that takes `$`, and closes over it.
 */
export interface BriefRefusal {
  readonly name: string
  /** Whether `override` passes it once and `unchecked` makes a log line of it. */
  readonly isPassable: boolean
  /** One sentence, or `null`. */
  readonly ask: (facts: RefusalFacts) => Promise<string | null>
}

/** What an entry of `BriefRefusal` is asked with. */
export interface RefusalFacts extends OrderFacts {
  /** Whether the session is the work's plan session, the one named `<work>-plan`. */
  readonly isPlanSession: boolean
  /** Whether the project's folder has git. It is asked at the first need, and once for the whole call. */
  readonly history: () => Promise<History>
  /** The orders in the work's folder, as `readOrders` gives them. They are read at the first need, and once for the call. */
  readonly orders: () => Promise<
    Gathered<{
      readonly name: string
      readonly path: string
      readonly text: string
      readonly succeeds: string | null
    }>
  >
}

/**
 * Which checklists an order names: the files of every rule together. A rule gives back each file or folder that is there
 * and could not be read, which ends the order's call.
 */
export interface ChecklistRule {
  readonly name: string
  readonly files: (facts: {
    readonly item: PlannedItem
    readonly job: string
    readonly work: Work
    /** Whose lists a reader's plan gives. Without them they are those of its job. */
    readonly perspectives?: ReaderPlan['perspectives']
    /** What is read, in place of the item's paths. */
    readonly paths?: readonly string[]
    /** The names a call or a reader's plan gives, among which `applies` still chooses. */
    readonly checklists?: readonly string[]
    readonly isFace?: boolean
  }) => Promise<Gathered<string>>
}

/**
 * Asked before an agent is dispatched and before a message starts an ended one again. The program's own send-back and the
 * start of an agent that waits for its own work pass it. What is held waits in the ledger under the trigger.
 */
export interface DispatchHold {
  readonly name: string
  /** The agent's name, as its order has it. */
  readonly ask: (scope: Scope, agent: string) => Promise<{ readonly trigger: string; readonly sentence: string } | null>
}

// The store

/** A file that could not be read. It is named to the person, never written over and never taken for a missing one. */
export interface Unreadable {
  readonly path: string
  /** The line of a segment, or `null` for the whole file. */
  readonly line: number | null
  /**
   * `held`: it could not be opened, as where another program holds it or this account may not read it. `slow`: it did not
   * come back within 20 seconds. Only `broken` says something of the content, so only that counts as old or damaged.
   */
  readonly cause: 'broken' | 'newer' | 'held' | 'slow'
  readonly reason: string
}

export type Found<T> =
  | { readonly kind: 'found'; readonly value: T }
  | { readonly kind: 'missing' }
  | { readonly kind: 'unreadable'; readonly file: Unreadable }

export type Written =
  | { readonly kind: 'written' }
  /**
   * Another program holds the file, or this account may not change it. Nothing was changed in it, and nothing will be
   * later.
   */
  | { readonly kind: 'held'; readonly path: string }
  /** Another conversation has taken the folder, or Claude Code has given up on the handler. Nothing was written. */
  | { readonly kind: 'stopped' }
  /** The file to be changed could not be read, so it stays as it is. */
  | { readonly kind: 'unreadable'; readonly file: Unreadable }

/** What a reading of many gives: what could be read, and what could not. */
export interface Gathered<T> {
  readonly items: readonly T[]
  readonly unreadable: readonly Unreadable[]
}

/** What a check of a landing is asked with: the agent's work as the agent left it, without a commit `land` itself made. */
export interface LandingFacts {
  readonly scope: Scope
  readonly agent: Helper
  /** The item of the agent's order, or `null` where the plan has none. */
  readonly item: PlannedItem | null
  readonly branch: string
  /** The agent's own commits, the newest first. */
  readonly commits: readonly string[]
  /**
   * Each path the landing changes, what an earlier agent's branch brought in included, and none that the steps alone
   * changed, from the repository's root.
   */
  readonly paths: readonly string[]
  /**
   * Each path that a commit of the project's steps on this branch changed, from the repository's root, as `runSteps` gives
   * them. The first asking has those of an earlier call of `land` alone, and the one before the last merge has all.
   */
  readonly stepPaths: readonly string[]
}

/** A reason for which a landing is refused before it merges anything. */
export interface LandingCheck {
  readonly name: string
  /** Whether `override` passes it once and `unchecked` makes a log line of it. */
  readonly isPassable: boolean
  /** One sentence, or `null`. */
  readonly ask: (facts: LandingFacts) => Promise<string | null>
}

/** A landing that was just taken back. */
interface Undone {
  readonly scope: Scope
  /** The name of the work whose landing it was, which may have ended, and its folder. */
  readonly work: string
  readonly folder: string
  /** The session of that work that is open, or the one that ended last. */
  readonly session: string
  /** The commit that was taken back, and the one that takes it back. */
  readonly landing: string
  readonly revert: string
  /** The item whose work it was, or `null` where the plan holds none. */
  readonly item: PlannedItem | null
  /** Whether what was taken back is itself an undo, so that the work stands again. */
  readonly isUndoOfUndo: boolean
}

/**
 * What an undo takes back beside the files, once the files are taken back. `logLine` finds the work this conversation
 * holds alone, so the line of a work that has ended goes by `lineInto` to the log in the folder given.
 */
export interface UndoPart {
  readonly name: string
  /** Its sentence for the result, or `null`. */
  readonly run: (undone: Undone) => Promise<string | null>
}

/** What an end of a session is judged by and told from, as the files stood before this call changed anything. */
export interface EndFacts {
  readonly call: Call
  /** The work's folder. */
  readonly folder: string
  readonly work: Work
  /** Where none is open, the one that ended last. */
  readonly session: Session
  /** `null` where none stands. One that cannot be read keeps the session open, and no part is asked. */
  readonly plan: Plan | null
  /** `null` too where `endsWork` is set, so that no part needs a rule of its own. */
  readonly next: PlannedSession | null
  readonly lines: readonly LogLine[]
  /** The person's words that the work ends here. */
  readonly endsWork: string | null
  /** Whether the end stands recorded already and this call gives the handback again. */
  readonly isAgain: boolean
  /**
   * What the clearing of the agents' trees left, one sentence each, with the agent's name, `null` where only the log knows
   * of the tree. Only a section is given it.
   */
  readonly stays?: readonly { readonly agent: string | null; readonly text: string }[]
}

/**
 * What `end` asks before it changes anything, or prints behind its own sentences. A bar gives the sentence that keeps the
 * session open, or `null`.
 */
export type EndPart =
  | { readonly kind: 'bar'; readonly name: string; readonly ask: (facts: EndFacts) => Promise<string | null> }
  | { readonly kind: 'section'; readonly name: string; readonly text: (facts: EndFacts) => Promise<string | null> }
  | { readonly kind: 'question'; readonly name: string; readonly ask: (facts: EndFacts) => Promise<EndQuestion | null> }

interface EndQuestion {
  readonly question: string
  readonly options: readonly string[]
  /** A text keeps the session open. */
  readonly settle: (words: string) => Promise<string | null>
}
