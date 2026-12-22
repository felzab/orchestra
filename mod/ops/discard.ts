// Gives up an agent's work: what it left stays on its branch for a time, and its tree goes.
import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'
import { noteByHand } from '../text/work.ts'

export function discard($: EngineInterface): Operation
export function discard(): Operation {
  return {
    name: 'discard',
    summary: "Gives up an agent's work and keeps it on its branch for a time",
    input: {
      type: 'object',
      properties: {
        agent: { type: 'string', minLength: 1, description: 'The agent whose work is given up, by its name.' },
        reason: { type: 'string', minLength: 1, description: 'Why it is given up, in one sentence.' },
      },
      required: ['agent', 'reason'],
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: () => Promise.resolve({ kind: 'failed', text: notYetTexts.operation('discard') }),
    byHand: [
      "Commit in the agent's tree what is not committed, with the message Unfinished work of <the agent's name>.",
      'Remove the tree with git worktree remove <the tree>, without --force, and leave the branch.',
      noteByHand,
    ],
  }
}
