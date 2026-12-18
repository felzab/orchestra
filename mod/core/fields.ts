// Reads what stands behind a typed `/orchestra:do`.
import { notBuilt } from './built.ts'
import type { InputSchema, JsonObject } from './types.ts'

export type Typed =
  /** Nothing was typed: the operations are listed. */
  | { readonly kind: 'list' }
  /** `<operation> ?`: the operation's fields are printed. */
  | { readonly kind: 'fields'; readonly operation: string }
  /** The fields as typed, not yet checked against the schema. */
  | { readonly kind: 'call'; readonly operation: string; readonly input: JsonObject }
  | { readonly kind: 'unknown'; readonly operation: string }
  /** With the place of the fault. */
  | { readonly kind: 'malformed'; readonly operation: string; readonly reason: string }

/** `inputOf` gives an operation's fields, by which a typed `3` becomes a number or stays a text, or `null` for none. */
export function readTyped(args: string, inputOf: (operation: string) => InputSchema | null): Typed {
  return notBuilt(args, inputOf)
}
