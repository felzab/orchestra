// Deletes what orchestra keeps on this computer, after the person's yes to the list of it. Nobody else may call it.
import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

export function remove($: EngineInterface): Operation
export function remove(): Operation {
  return {
    name: 'remove',
    summary: 'Deletes a work, or everything orchestra keeps on this computer, after a question',
    input: {
      type: 'object',
      properties: {
        work: {
          type: 'string',
          minLength: 1,
          description: 'The work to delete. Without it, everything orchestra keeps on this computer.',
        },
      },
      additionalProperties: false,
    },
    callers: ['person'],
    changes: ({ work }) => (work === undefined ? 'the work' : 'outside the work'),
    handler: () => Promise.resolve({ kind: 'failed', text: notYetTexts.operation('remove') }),
    byHand: ['Claude never does this by hand. Name the folders to the person, who deletes them.'],
  }
}
