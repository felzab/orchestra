// Takes the secrets out of the person's words before they are written to any file.
import type { EngineInterface } from 'claude-code'
import { cutPieces, findMasked, findSecrets, takeOut, type Span } from '../core/secrets.ts'
import type { Call, Scope } from '../core/types.ts'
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
 * of their own, whose answer holds it.
 */
export async function maskWords(
  $: EngineInterface,
  scope: Scope & Partial<Pick<Call, 'caller'>>,
  text: string,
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
      showFault($, { ...redactPlace, isAnswered: scope.caller === 'person' }, told)
      fault = told.text
    }
  }
  const kept = takeOut(text, spans, secretStrings.removed)
  return { text: kept, isMasked: kept !== text, fault }
}

/** What Claude Code alone finds and looks so is mostly a word, as "at" in "Passwords: at least 12 characters". */
const isWord = /^(?:.{1,7}|\p{Lu}?\p{Ll}+)$/su

const redactPlace = {
  event: 'session.redact',
  operation: null,
  tool: null,
  agentId: null,
  payload: null,
}
