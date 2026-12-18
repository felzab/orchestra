import type { EngineInterface } from 'claude-code'
import type { Call, Operation, Outcome } from '../core/types.ts'
import { look } from '../io/holder.ts'
import { maskWords } from '../io/words.ts'
import { secretStrings } from '../text/secrets.ts'
import { statusTexts } from '../text/status.ts'

export function override($: EngineInterface): Operation {
  return {
    name: 'override',
    summary: 'Passes the next refusal by rule, once',
    input: {
      type: 'object',
      properties: {
        reason: { type: 'string', minLength: 1, description: 'Why the refusal is passed. It goes into the log.' },
      },
      required: ['reason'],
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runOverride($, call),
    byHand: ['A refusal by rule stays a refusal: ask the person.'],
  }
}

/** Only notes the reason: the dispatch passes the refusal and writes the log's line, with this reason in it. */
async function runOverride($: EngineInterface, call: Call): Promise<Outcome> {
  const { text: reason, isMasked, fault } = await maskWords($, call, call.input.reason as string)
  await $.state.set({ plugin: 'orchestra', key: 'passOnce' }, { reason })
  // Elsewhere the dispatch finds no log to write the line into.
  const isLogged = (await look($, call)).kind === 'holds'
  const said = [
    statusTexts.passesNext(isLogged),
    ...(isMasked ? [secretStrings.notKept] : []),
    ...(fault === null ? [] : [fault]),
  ]
  return { kind: 'ran', text: said.join(' ') }
}
