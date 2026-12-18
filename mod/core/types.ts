// The words the modules of the mod agree on. Types alone: nothing here runs.
import type { EngineInterface, PromptOrigin } from 'claude-code'

export type JsonValue = string | number | boolean | null | readonly JsonValue[] | JsonObject
export interface JsonObject {
  readonly [key: string]: JsonValue
}

// An operation and a call of it

/** Who calls: an agent by its id on the event, the coordinator by its absence, the person or a script by typing. */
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
}
export type SchemaType = 'string' | 'integer' | 'number' | 'boolean' | 'object' | 'array' | 'null'

/** An operation's fields. A field it does not name is refused, so a misspelt one never passes unseen. */
export interface InputSchema extends Schema {
  readonly type: 'object'
  readonly properties: Readonly<Record<string, Schema>>
  readonly additionalProperties: false
}

export interface Operation {
  /** The one name of the operation, its tool and its typed form: a verb or verb-noun in kebab-case. */
  readonly name: string
  readonly summary: string
  readonly input: InputSchema
  readonly callers: readonly Caller[]
  readonly changes: Touch | ((input: JsonObject) => Touch)
  readonly handler: (call: Call) => Promise<Outcome>
  /** The steps that do the work without the program, one entry a step. */
  readonly byHand: readonly string[]
}

/** One call, after its fields were checked. */
export interface Call {
  readonly $: EngineInterface
  readonly input: JsonObject
  readonly caller: Caller
  readonly agentId: string | null
  /** `null` for a tool call, which carries no origin. */
  readonly origin: PromptOrigin['kind'] | null
  /** Whether it counts as typed by the person. */
  readonly isTyped: boolean
  readonly place: Place
  /** Aborted when Claude Code has given up on the handler. Look at it after each wait, before a write. */
  readonly signal: AbortSignal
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

/** What an operation came to. A malformed call never reaches a handler, and the registry alone answers it. */
export type Outcome =
  | { readonly kind: 'ran'; readonly text: string }
  /** It did its work and the answer is no, as where a step of `doctor` did not pass. */
  | { readonly kind: 'failed'; readonly text: string }
  | { readonly kind: 'refused'; readonly refusal: Refusal }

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

// The store

/** A file that could not be read. It is named to the person, never written over and never taken for a missing one. */
export interface Unreadable {
  readonly path: string
  /** The line of a segment, or `null` for the whole file. */
  readonly line: number | null
  readonly reason: string
}

export type Found<T> =
  | { readonly kind: 'found'; readonly value: T }
  | { readonly kind: 'missing' }
  | { readonly kind: 'unreadable'; readonly file: Unreadable }

export type Written =
  | { readonly kind: 'written' }
  /** Another program holds the file. The change is not saved yet and is tried again at the next write. */
  | { readonly kind: 'held'; readonly path: string }
  /** A guard said no, as where another conversation has taken the folder. Nothing was written. */
  | { readonly kind: 'stopped' }

/** What a reading of many gives: what could be read, and what could not. */
export interface Gathered<T> {
  readonly items: readonly T[]
  readonly unreadable: readonly Unreadable[]
}
