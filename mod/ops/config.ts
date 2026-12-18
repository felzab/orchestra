import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import { touchOf } from '../core/config.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'

export function config($: EngineInterface): Operation {
  return {
    name: 'config',
    summary: 'Prints the settings in force, or changes some',
    input: {
      type: 'object',
      properties: {
        set: { type: 'object', description: 'The names and their new values; null gives a default back.' },
      },
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: ({ set }) => (typeof set === 'object' && set !== null ? touchOf(Object.keys(set)) : 'nothing'),
    handler: (call) => run($, call),
    byHand: [
      "Change one of the person's values in my-settings.json with the Edit tool; docs/configuration.md lists them.",
      "Change the weekly stop in the account's file under accounts/.",
      "Change one of the project's values in .claude/orchestra/config.json.",
    ],
  }
}

function run($: EngineInterface, call: Call): Promise<Outcome> {
  return notBuilt($, call)
}
