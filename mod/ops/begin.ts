import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'

export function begin($: EngineInterface): Operation {
  return {
    name: 'begin',
    summary: 'Finds the work that waits in this folder and goes on with it',
    input: {
      type: 'object',
      properties: {
        work: { type: 'string', description: 'The work to go on with, where several wait.' },
        new: { type: 'boolean', description: 'True for a new work.' },
      },
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'outside the work',
    handler: (call) => run($, call),
    byHand: [
      'Find the work whose work.json in the data root names this folder and has no end.',
      "Read the folder's file in held/. It may name another conversation whose session has no end. If its log was written in the last five minutes, or in the last hour while a helper is running, say which one it is and ask before going on.",
      'Write this conversation into that file.',
      "Read work.json, plan.json and the last note in the work's folder.",
      'Run the precondition commands of the next session and say what was found.',
    ],
  }
}

function run($: EngineInterface, call: Call): Promise<Outcome> {
  return notBuilt($, call)
}
