// Takes the secrets out of the person's words, and an agent's, before they are written to any file.
import type { EngineInterface } from 'claude-code'
import { cutPieces, findMasked, findSecrets, takeOut, type Span } from '../core/secrets.ts'
import type { Call, JsonValue, Scope } from '../core/types.ts'
import { secretStrings } from '../text/secrets.ts'
import { recordFault, showFault } from './fault.ts'

export interface Masked {
  readonly text: string
  /** Whether something was taken out, which the person is told once with `secretStrings.notKept`. */
  readonly isMasked: boolean
  /** The sentence for the answer where Claude Code could not look and the shapes alone decided, or `null`. */
  readonly fault: string | null
}

/**
 * Looks in two ways, by Claude Code's own rules and by the shapes of `findSecrets`. Where Claude Code's cannot run, the
 * shapes decide alone and the fault is recorded once, without a word of the text. The person is shown it, but for a call
 * of their own, whose answer holds it. `scope` is `null` before a call has one, and `instead` stands in a secret's place.
 */
export async function maskWords(
  $: EngineInterface,
  scope: (Scope & Partial<Pick<Call, 'caller'>>) | null,
  text: string,
  instead: string = secretStrings.removed,
): Promise<Masked> {
  const spans: Span[] = [...findSecrets(text)]
  let fault: string | null = null
  for (const piece of cutPieces(text)) {
    try {
      const masked = await $.session.redact(piece.text)
      for (const { start, end } of findMasked(piece.text, masked))
        if (!isWord.test(piece.text.slice(start, end).normalize('NFC')))
          spans.push({ start: piece.start + start, end: piece.start + end })
    } catch (error) {
      if (fault !== null) continue
      const told = await recordFault($, scope, error, redactPlace)
      showFault($, { ...redactPlace, isAnswered: scope?.caller === 'person' }, told)
      fault = told.text
    }
  }
  const kept = takeOut(text, spans, instead)
  return { text: kept, isMasked: kept !== text, fault }
}

/** A value with each text in it taken through `maskWords`. */
export interface MaskedValue {
  readonly value: JsonValue
  /** The place of each text a secret was taken out of, as a misfit names a field, such as `items[0].title`. */
  readonly fields: readonly string[]
  /** The first sentence where Claude Code could not look and the shapes decided alone, or `null`. */
  readonly fault: string | null
}

/**
 * Takes every text within a value through `maskWords`, at any depth, and keeps the rest as it is. `field` names the value
 * as a misfit names a field, and `''` names none, so that each place within it is named from there.
 */
export async function maskValue(
  $: EngineInterface,
  scope: Scope & Partial<Pick<Call, 'caller'>>,
  value: JsonValue,
  field: string,
): Promise<MaskedValue> {
  const fields: string[] = []
  const seen = { fault: null as string | null }
  const mask = async (inner: JsonValue, at: string): Promise<JsonValue> => {
    if (typeof inner === 'string') {
      const masked = await maskWords($, scope, inner)
      if (masked.isMasked) fields.push(at)
      seen.fault ??= masked.fault
      return masked.text
    }
    if (inner === null || typeof inner !== 'object') return inner
    const entries = isList(inner) ? [...inner.entries()] : Object.entries(inner)
    const done: [string | number, JsonValue][] = []
    for (const [key, one] of entries) {
      const place = typeof key === 'number' ? `${at}[${String(key)}]` : at === '' ? key : `${at}.${key}`
      done.push([key, await mask(one, place)])
    }
    return isList(inner) ? done.map(([, one]) => one) : Object.fromEntries(done)
  }
  return { value: await mask(value, field), fields, fault: seen.fault }
}

const isList = (value: JsonValue): value is readonly JsonValue[] => Array.isArray(value)

/** What Claude Code alone finds and looks so is mostly a word, as "at" in "Passwords: at least 12 characters". */
const isWord = /^(?:.{1,7}|\p{Lu}?\p{Ll}+)$/su

const redactPlace = {
  event: 'session.redact',
  operation: null,
  tool: null,
  agentId: null,
  payload: null,
}
