// Has the work read by agents that wrote none of it: a stage at a time, each from its first order to its close.
import type { EngineInterface } from 'claude-code'
import { stages } from '../core/records.ts'
import type { Call, InputSchema, JsonObject, Operation, Outcome, Passable } from '../core/types.ts'
import { reviewTexts as texts } from '../text/review.ts'
import { noteByHand } from '../text/work.ts'
import { endStage } from './review-end.ts'
import { orderFinal } from './review-final.ts'
import { readFix } from './review-fix.ts'
import { orderReaders } from './review-orders.ts'

const input: InputSchema = {
  type: 'object',
  properties: {
    stage: { enum: stages, description: texts.stage },
    item: { type: 'string', pattern: '^S[1-9]\\d*$', description: texts.item },
    span: {
      type: 'object',
      description: texts.span,
      properties: {
        range: { type: 'string', minLength: 1, description: texts.range },
        paths: { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1, description: texts.paths },
        face: { type: 'boolean', description: texts.face },
        flows: { type: 'array', items: { type: 'string', minLength: 1 }, description: texts.flows },
      },
      required: ['range'],
      additionalProperties: false,
    },
    fix: { type: 'string', minLength: 1, description: texts.fix },
    end: { enum: [true], description: texts.end },
  },
  required: ['stage'],
  additionalProperties: false,
}

export function review($: EngineInterface): Operation {
  return {
    name: 'review',
    summary: 'Has the work read by agents that wrote none of it, a stage at a time',
    input,
    findMisfit,
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runReview($, call),
    byHand: [
      'Send out a reader that wrote none of the work, with the commit to read and the lines it has to meet.',
      noteByHand,
    ],
  }
}

function findMisfit({ stage, item, span, fix, end }: JsonObject): string | null {
  const given = Object.entries({ item, span, fix }).flatMap(([name, value]) => (value === undefined ? [] : [name]))
  const [first] = given
  if (end !== undefined) return first === undefined ? null : texts.notBeside('end', first)
  if (fix !== undefined) return span === undefined ? null : texts.notBeside('fix', 'span')
  // Its span is read at a whole; the last reading has the whole work for its span.
  if (stage === 'final' && first !== undefined) return texts.foreign(first, stage)
  if (stage === 'whole' && item !== undefined) return texts.foreign('item', stage)
  return stage === 'slice' && item === undefined ? texts.itemMissing : null
}

function runReview($: EngineInterface, call: Call): Promise<Outcome | Passable> {
  const { stage, fix, end } = call.input
  if (end !== undefined) return endStage($, call)
  if (fix !== undefined) return readFix($, call)
  return stage === 'final' ? orderFinal($, call) : orderReaders($, call)
}
