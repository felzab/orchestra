// Takes the secrets out of a text of the person's or an agent's before it is written to any file.
import type { EngineInterface } from 'claude-code'
import { cutPieces, findMasked, findSecrets, takeOut, type Span } from '../core/secrets.ts'
import type { JsonValue } from '../core/types.ts'
import { secretStrings } from '../text/secrets.ts'
import { orFault } from './fault.ts'

export interface Masked {
  readonly text: string
  /** Whether something was taken out, which the person is told once with `secretStrings.notKept`. */
  readonly isMasked: boolean
}

/**
 * Looks in two ways, by Claude Code's own rules and by the shapes of `findSecrets`. Where Claude Code's cannot run, the shapes
 * decide alone. `instead` stands in a secret's place.
 */
export async function maskWords($: EngineInterface, text: string, instead: string = secretStrings.removed): Promise<Masked> {
  const spans: Span[] = [...findSecrets(text)]
  for (const piece of cutPieces(text)) {
    const masked = await orFault($, { event: 'session.redact' }, () => $.session.redact(piece.text))
    if (masked === null) break
    for (const { start, end } of findMasked(piece.text, masked)) {
      if (!isWord.test(piece.text.slice(start, end).normalize('NFC')))
        spans.push({ start: piece.start + start, end: piece.start + end })
    }
  }
  const kept = takeOut(text, spans, instead)
  return { text: kept, isMasked: kept !== text }
}

/** What Claude Code alone finds and looks so is mostly a word, as "at" in "Passwords: at least 12 characters". */
const isWord = /^(?:.{1,7}|\p{Lu}?\p{Ll}+)$/su

export interface MaskedValue {
  readonly value: JsonValue
  /** The place of each text a secret was taken out of, as a misfit names a field, such as `items[0].title`. */
  readonly fields: readonly string[]
}

/** Takes every text within a value through `maskWords`, at any depth, and keeps the rest as it is. */
export async function maskValue($: EngineInterface, value: JsonValue): Promise<MaskedValue> {
  const fields: string[] = []
  const mask = async (inner: JsonValue, at: string): Promise<JsonValue> => {
    if (typeof inner === 'string') {
      const { text, isMasked } = await maskWords($, inner)
      if (isMasked) fields.push(at)
      return text
    }
    if (inner === null || typeof inner !== 'object') return inner
    if (isList(inner)) return Promise.all(inner.map((one, index) => mask(one, `${at}[${String(index)}]`)))
    const entries = Object.entries(inner).map(
      async ([key, one]) => [key, await mask(one, at === '' ? key : `${at}.${key}`)] as const,
    )
    return Object.fromEntries(await Promise.all(entries))
  }
  return { value: await mask(value, ''), fields }
}

const isList = (value: JsonValue): value is readonly JsonValue[] => Array.isArray(value)
