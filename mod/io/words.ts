// Takes the secrets out of the person's words before they are written to any file.
import type { EngineInterface } from 'claude-code'
import { cutPieces, findMasked, findSecrets, takeOut, type Span } from '../core/secrets.ts'
import type { Scope } from '../core/types.ts'
import { secretStrings } from '../text/secrets.ts'
import { recordFault } from './fault.ts'

export interface Masked {
  readonly text: string
  /** Whether something was taken out, which the person is told once with `secretStrings.notKept`. */
  readonly isMasked: boolean
}

/**
 * Looks in two ways, by Claude Code's own rules and by the shapes of `findSecrets`. Where Claude Code's cannot run, the
 * shapes decide alone and the fault is recorded once, without a word of the text.
 */
export async function maskWords($: EngineInterface, scope: Scope, text: string): Promise<Masked> {
  const spans: Span[] = [...findSecrets(text)]
  let isRecorded = false
  for (const piece of cutPieces(text)) {
    try {
      const masked = await $.session.redact(piece.text)
      for (const { start, end } of findMasked(piece.text, masked))
        spans.push({ start: piece.start + start, end: piece.start + end })
    } catch (error) {
      if (!isRecorded) await recordFault($, scope, error, redactPlace)
      isRecorded = true
    }
  }
  const kept = takeOut(text, spans, secretStrings.removed)
  return { text: kept, isMasked: kept !== text }
}

const redactPlace = {
  event: 'session.redact',
  operation: null,
  tool: null,
  agentType: null,
  permissionMode: null,
  payload: null,
}
