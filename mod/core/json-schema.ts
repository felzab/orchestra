// Checks a value against the part of JSON Schema the program reads.
import { notBuilt } from './built.ts'
import type { JsonValue, Schema } from './types.ts'

/** What does not fit, as the field and what it allows, or `null` where the value fits. */
export function findMisfit(schema: Schema, value: JsonValue): string | null {
  return notBuilt(schema, value)
}
