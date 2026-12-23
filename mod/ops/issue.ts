// Writes a text for orchestra's own tracker.
import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'

export function issue(_$: EngineInterface): Operation {
  return {
    name: 'issue',
    summary: "Writes a report, a question or a wish for orchestra's tracker",
    input: { type: 'object', properties: {}, additionalProperties: false },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: () => Promise.resolve({ kind: 'failed', text: 'Not built yet.' }),
    byHand: ["Write the text yourself, and let the person open orchestra's tracker and send it."],
  }
}
