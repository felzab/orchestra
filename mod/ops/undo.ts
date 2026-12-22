// Takes a landing back by one commit, whichever folder it is.
import type { EngineInterface } from 'claude-code'
import type { UndoPart, Operation } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'
import { noteByHand } from '../text/work.ts'

export function undo($: EngineInterface, parts: readonly UndoPart[]): Operation
export function undo(): Operation {
  return {
    name: 'undo',
    summary: 'Takes back the last landing, or the one named',
    input: {
      type: 'object',
      properties: {
        landing: {
          type: 'string',
          minLength: 1,
          description:
            "The landing to take back, by its commit or its agent's name. Without it, the last one that stands.",
        },
      },
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: () => Promise.resolve({ kind: 'failed', text: notYetTexts.operation('undo') }),
    byHand: [
      'Run git revert --no-edit -m 1 <the landing>, and at a conflict git revert --abort; then ask the person which change to keep.',
      'Never run git clean.',
      'Say which item is open again.',
      noteByHand,
    ],
  }
}
