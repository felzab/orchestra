// The words the modules of the mod agree on. Types alone: nothing here runs.
//
// Claude Code reads which of its calls a mod makes by following `$`, and refuses a mod where it loses sight of it. `$` is
// passed to a `function` declared in a file of the mod's own and imported by its name. It never stands in an object, in a
// rest parameter or in a call through `import * as`, and never goes to a constant that holds a function or to a function
// taken out of a list. So no type here holds it: it is the first parameter of each function that needs it.

export type JsonValue = string | number | boolean | null | readonly JsonValue[] | JsonObject
export interface JsonObject {
  readonly [key: string]: JsonValue
}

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

/** How a tool of orchestra's is offered to Claude. */
export interface ToolForm {
  /** One lower-case word, which Claude Code offers as `mcp__orchestra__<name>`. */
  readonly name: string
  readonly summary: string
  /** A field it does not name is refused, so that a misspelt one never passes unseen. */
  readonly input: Schema & {
    readonly type: 'object'
    readonly properties: Readonly<Record<string, Schema>>
    readonly additionalProperties: false
  }
}

/** What a tool or a typed command answers. */
export interface Answer {
  /** Whether it did what it was called for. Where it did not, Claude reads the text as an error, and a command ends with 1. */
  readonly isDone: boolean
  readonly text: string
}

/** What came of a look at a file. One that cannot be read is named to the person, never written over and never taken for a missing one. */
export type Read<T> =
  | { readonly kind: 'found'; readonly value: T }
  | { readonly kind: 'missing' }
  /** `why` is a clause with the path in front and without a full stop. */
  | { readonly kind: 'unreadable'; readonly why: string }
