// Reads what stands behind a typed `/orchestra:do`.
import { fieldTexts } from '../text/fields.ts'
import { fieldOf, isOfType, typesOf } from './json-schema.ts'
import { findSecrets, takeOut } from './secrets.ts'
import type { InputSchema, JsonObject, JsonValue, Schema } from './types.ts'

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

/** The command somebody typed, and the words of `/orchestra:do` it stands for, which nobody typed. */
export interface TypedPage {
  readonly command: string
  readonly words: string
}

const doPage: TypedPage = { command: 'orchestra:do', words: '' }

/** `inputOf` gives an operation's fields, by which a typed `3` becomes a number or stays a text, or `null` for none. */
export function readTyped(
  args: string,
  inputOf: (operation: string) => InputSchema | null,
  page: TypedPage = doPage,
): Typed {
  const text = `${page.words}${args}`.trim()
  if (text === '') return { kind: 'list' }
  const [operation = ''] = text.split(/\s/, 1)
  const schema = inputOf(operation)
  if (schema === null) return { kind: 'unknown', operation }
  if (text.slice(operation.length).trim() === '?') return { kind: 'fields', operation }
  const scan = new Scan(text, operation.length, page)
  scan.take(space)
  const read = text[scan.at] === '{' ? readWhole(scan) : readFields(scan, schema)
  return 'input' in read
    ? { kind: 'call', operation, input: read.input }
    : { kind: 'malformed', operation, reason: read.reason }
}

type Input = { readonly input: JsonObject } | Refused
type Value = { readonly value: JsonValue } | Refused
interface Refused {
  readonly reason: string
}

const space = /\s*/y
/** The space of RFC 8259, which is less than `\s`: a no-break space from a web page is none. */
const jsonSpace = /[ \t\n\r]*/y
const jsonText = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y
const jsonScalar = new RegExp(`${jsonText.source}|-?(?:0|[1-9]\\d*)(?:\\.\\d+)?(?:[eE][+-]?\\d+)?|true|false|null`, 'y')

/** A place in the text, which moves on over what is taken and stays at the first thing that is not expected. */
class Scan {
  readonly text: string
  at: number
  private readonly page: TypedPage

  constructor(text: string, at: number, page: TypedPage) {
    this.text = text
    this.at = at
    this.page = page
  }

  /** Moves over what the pattern, which is sticky, matches here, and gives it, or `null` where it matches nothing. */
  take(pattern: RegExp): RegExpExecArray | null {
    pattern.lastIndex = this.at
    const match = pattern.exec(this.text)
    if (match) this.at += match[0].length
    return match
  }

  skip(character: string): boolean {
    const isThere = this.text[this.at] === character
    if (isThere) this.at += 1
    return isThere
  }

  /** Moves over one JSON value. `JSON.parse` tells neither where a value ends nor, in each engine, where it is wrong. */
  skipJson(): boolean {
    this.take(jsonSpace)
    if (this.skip('[')) return this.skipEntries(']', () => this.skipJson())
    if (this.skip('{')) return this.skipEntries('}', () => this.skipName() && this.skipJson())
    return this.take(jsonScalar) !== null
  }

  private skipName(): boolean {
    this.take(jsonSpace)
    if (!this.take(jsonText)) return false
    this.take(jsonSpace)
    return this.skip(':')
  }

  private skipEntries(end: string, skipEntry: () => boolean): boolean {
    this.take(jsonSpace)
    if (this.skip(end)) return true
    do {
      if (!skipEntry()) return false
      this.take(jsonSpace)
    } while (this.skip(','))
    return this.skip(end)
  }

  isAtEnd(): boolean {
    return this.at >= this.text.length
  }

  /**
   * The place as a person counts it, behind the command and its space, and what stands there without its secrets. Those
   * are looked for in the whole text, since the name that tells a password may stand before the place.
   */
  place(at = this.at): [{ character: number; command: string }, string] {
    const { command, words } = this.page
    const spans = findSecrets(this.text)
      .filter(({ end }) => end > at)
      .map(({ start, end }) => ({ start: Math.max(start - at, 0), end: end - at }))
    return [{ character: at + 1 - words.length, command }, takeOut(this.text.slice(at), spans, fieldTexts.secret)]
  }
}

function readWhole(scan: Scan): Input {
  const start = scan.at
  if (!scan.skipJson()) return { reason: fieldTexts.badJson(null, ...scan.place()) }
  if (!scan.isAtEnd()) return { reason: fieldTexts.afterJson(...scan.place(afterSpace(scan))) }
  return { input: JSON.parse(scan.text.slice(start)) as JsonObject }
}

function afterSpace(scan: Scan): number {
  scan.take(jsonSpace)
  return scan.at
}

/** Where a text stops being one JSON value, counted from 0, or `null` where it is one. */
export function jsonFaultAt(text: string): number | null {
  const scan = new Scan(text, 0, doPage)
  return scan.skipJson() && afterSpace(scan) === text.length ? null : scan.at
}

function readFields(scan: Scan, schema: InputSchema): Input {
  const fields = new Map<string, JsonValue>()
  while (!scan.isAtEnd()) {
    const start = scan.at
    const name = scan.take(/([^\s="'[\]{}]+)=/y)?.[1]
    if (name === undefined) return { reason: fieldTexts.noField(...scan.place()) }
    if (fields.has(name)) return { reason: fieldTexts.twice(name, ...scan.place(start)) }
    const read = readValue(scan, name, fieldOf(schema, name) ?? {})
    if ('reason' in read) return read
    if (!scan.isAtEnd() && !/\s/.test(scan.text.charAt(scan.at))) {
      return { reason: fieldTexts.notApart(name, ...scan.place()) }
    }
    fields.set(name, read.value)
    scan.take(space)
  }
  return { input: Object.fromEntries(fields) }
}

function readValue(scan: Scan, name: string, schema: Schema): Value {
  const types = typesOf(schema)
  const start = scan.at
  if (scan.skip('"')) {
    const text = readQuoted(scan)
    if (text === null) return { reason: fieldTexts.unclosed(name, ...scan.place(start)) }
    // Whoever quotes a value that may be a text means the text.
    return { value: types.includes('string') ? text : byType(text, types) }
  }
  const isQuoted = scan.skip("'")
  if (isQuoted) scan.take(space)
  const opens = /[[{]/.test(scan.text.charAt(scan.at))
  if (isQuoted && !opens) return { reason: fieldTexts.notInSingleQuotes(name, ...scan.place(start)) }
  if (isQuoted || (opens && (types.includes('array') || types.includes('object')))) {
    const from = scan.at
    if (!scan.skipJson()) return { reason: fieldTexts.badJson(name, ...scan.place()) }
    const json = scan.text.slice(from, scan.at)
    if (isQuoted) {
      scan.take(space)
      if (!scan.skip("'")) return { reason: fieldTexts.unclosed(name, ...scan.place(start)) }
    }
    return { value: byType(json, types) }
  }
  return { value: byType(scan.take(/\S*/y)?.[0] ?? '', types) }
}

/**
 * The text up to the closing quote, or `null` where there is none. A backslash counts as itself but before a quote, so
 * that a path of Windows is typed as it is: `\"` is a quote in the text, and `\\"` a backslash and the end. That is the
 * rule of https://learn.microsoft.com/en-us/cpp/c-language/parsing-c-command-line-arguments
 */
function readQuoted(scan: Scan): string | null {
  let text = ''
  for (;;) {
    const part = scan.take(/([^"]*?)(\\*)"/y)
    if (!part) return null
    const [, words = '', slashes = ''] = part
    text += words + slashes.slice(0, slashes.length / 2)
    if (slashes.length % 2 === 0) return text
    text += '"'
  }
}

/** The value a text stands for where the field takes its type, and otherwise the text, which the schema then refuses. */
function byType(text: string, types: ReturnType<typeof typesOf>): JsonValue {
  try {
    const value = JSON.parse(text) as JsonValue
    return typeof value !== 'string' && isOfType(types, value) ? value : text
  } catch {
    return text
  }
}
