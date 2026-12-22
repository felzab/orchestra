// Brings an agent's work from its tree onto the session's branch, as one commit that `undo` takes back.
import type { EngineInterface } from 'claude-code'
import type { LandingCheck, Operation } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'
import { noteByHand } from '../text/work.ts'

export function land($: EngineInterface, checks: readonly LandingCheck[]): Operation
export function land(): Operation {
  return {
    name: 'land',
    summary: "Lands a writer's work on the session's branch",
    input: {
      type: 'object',
      properties: {
        agent: { type: 'string', minLength: 1, description: 'The writer whose work lands, by its name.' },
      },
      required: ['agent'],
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: () => Promise.resolve({ kind: 'failed', text: notYetTexts.operation('land') }),
    byHand: [
      "In the writer's tree run git merge --no-ff --no-edit <the session's branch>, and at a conflict git merge --abort.",
      "Run the project's steps there by their commands, and commit there what they changed.",
      "Look through the changed paths. Where the person's rules deny one of them to Edit, land nothing and name the path.",
      "In the session's checkout run git merge --no-ff --no-edit <the writer's branch>.",
      noteByHand,
    ],
  }
}
