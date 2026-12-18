// Reads what stands in a file of JSON.
import { storeTexts } from '../text/store.ts'
import type { Form, JsonValue, Read } from './types.ts'

/** One JSON value in the form asked for. Windows programs open a text with a byte order mark, which is passed over. */
export function parseAs<T>(text: string, form: Form<T>): Read<T> {
  const json = text.replace(/^\uFEFF/, '')
  if (json.trim() === '') return { kind: 'misfit', cause: 'broken', reason: storeTexts.empty }
  let value: JsonValue
  try {
    value = JSON.parse(json) as JsonValue
  } catch (error) {
    const fault = error instanceof Error ? error.message : String(error)
    return { kind: 'misfit', cause: 'broken', reason: storeTexts.noJson(fault) }
  }
  return form(value)
}
