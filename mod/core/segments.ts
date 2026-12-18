// What stands in a file of JSON or of JSON lines, and which segment of a log or a ledger the next line goes into.
import { configFileTexts } from '../text/config-file.ts'
import { storeTexts } from '../text/store.ts'
import { jsonFaultAt } from './fields.ts'
import type { Form, Gathered, JsonValue, Read, Unreadable } from './types.ts'

/** The size, in bytes, from which a segment takes no more lines. Claude Code reads and writes at most four times that. */
const closedFrom = 1024 * 1024

const segmentName = (number: number): string => `${String(number).padStart(4, '0')}.jsonl`

const numberOf = (name: string): number => Number(/^(\d{4,})\.jsonl$/.exec(name)?.[1] ?? 0)

/** The names of a folder that are segments, oldest first. */
export function segmentsOf(names: readonly string[]): readonly string[] {
  return names.filter((name) => numberOf(name) > 0).sort((a, b) => numberOf(a) - numberOf(b))
}

/**
 * The segment the next line of a folder goes into. An empty file is a broken one, which nothing is written over, so the
 * one behind it is used.
 */
export function nextSegment(files: readonly { readonly name: string; readonly size: number }[]): string {
  const name = segmentsOf(files.map((file) => file.name)).at(-1)
  if (name === undefined) return segmentName(1)
  const size = files.find((file) => file.name === name)?.size ?? 0
  return size > 0 && size < closedFrom ? name : segmentName(numberOf(name) + 1)
}

/** The text of a file of lines with one more. A last line that was cut short stays, on a line of its own. */
export function addLine(old: string | null, line: string): string {
  return old === null || old.endsWith('\n') ? `${old ?? ''}${line}\n` : `${old}\n${line}\n`
}

/** One JSON value in the form asked for. Windows programs open a text with a byte order mark, which is passed over. */
export function parseAs<T>(text: string, form: Form<T>): Read<T> {
  const json = text.replace(/^\uFEFF/, '')
  if (json.trim() === '') return { kind: 'misfit', cause: 'broken', reason: storeTexts.empty }
  let value: JsonValue
  try {
    value = JSON.parse(json) as JsonValue
  } catch (error) {
    const fault = placeOfFault(json) ?? (error instanceof Error ? error.message : String(error))
    return { kind: 'misfit', cause: 'broken', reason: storeTexts.noJson(fault) }
  }
  return form(value)
}

/** Where a text is no valid JSON, which the engine's own words do not say. One line alone is not numbered. */
function placeOfFault(json: string): string | null {
  const at = jsonFaultAt(json)
  if (at === null) return null
  const before = json.slice(0, at).split('\n')
  return configFileTexts.place(json.includes('\n') ? before.length : null, (before.at(-1)?.length ?? 0) + 1)
}

/**
 * The last `most` lines of a file of JSON lines, oldest first, and each line that cannot be read from the first of those
 * on. Blank lines count for the numbers alone.
 */
export function parseLines<T>(path: string, text: string, form: Form<T>, most: number): Gathered<T> {
  const unreadable: Unreadable[] = []
  if (text === '') {
    return { items: [], unreadable: [{ path, line: null, cause: 'broken', reason: storeTexts.empty }] }
  }
  const items: T[] = []
  const lines = text.split('\n')
  for (let at = lines.length; at > 0 && items.length < most; at -= 1) {
    const line = lines[at - 1] ?? ''
    if (line.trim() === '') continue
    const read = parseAs(line, form)
    if (read.kind === 'fits') items.push(read.value)
    else unreadable.push({ path, line: at, cause: read.cause, reason: read.reason })
  }
  return { items: items.reverse(), unreadable: unreadable.reverse() }
}
