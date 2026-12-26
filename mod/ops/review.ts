// Has the work read by agents that wrote none of it: a stage at a time, each from its first order to its close.
import type { EngineInterface } from 'claude-code'
import { stages } from '../core/records.ts'
import type { Call, InputSchema, JsonObject, Operation, Outcome, Passable } from '../core/types.ts'
import { reviewTexts as texts } from '../text/review.ts'
import { noteByHand } from '../text/work.ts'
import { line } from './plan.ts'
import { endStage } from './review-end.ts'
import { orderFinal } from './review-final.ts'
import { readFix } from './review-fix.ts'
import { type OrderLists, orderReaders } from './review-orders.ts'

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
    harm: { ...line, description: texts.harm },
    flow: { type: 'string', minLength: 1, description: texts.flow },
    fix: { type: 'string', minLength: 1, description: texts.fix },
    end: { enum: [true], description: texts.end },
  },
  required: ['stage'],
  additionalProperties: false,
}

export function review($: EngineInterface, lists: OrderLists): Operation {
  return {
    name: 'review',
    summary: texts.summary,
    input,
    findMisfit,
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runReview($, call, lists),
    byHand: [...texts.byHand, noteByHand],
  }
}

function findMisfit({ stage, item, span, harm, flow, fix, end }: JsonObject): string | null {
  if (harm !== undefined && (stage !== 'slice' || (end ?? fix) !== undefined)) return texts.harmAlone
  if (flow !== undefined && (stage !== 'exercise' || item === undefined || (end ?? fix) !== undefined)) return texts.flowAlone
  if (end !== undefined && fix !== undefined) return texts.notBeside('end', 'fix')
  // What stands open has its span already.
  if (span !== undefined && (end ?? fix) !== undefined) return texts.notBeside(end === undefined ? 'fix' : 'end', 'span')
  // The last reading has the whole work for its span.
  if (stage === 'final' && span !== undefined) return texts.foreign('span', stage)
  if ((stage === 'final' || stage === 'whole') && item !== undefined) return texts.foreign('item', stage)
  if (item !== undefined && span !== undefined) return texts.notBeside('item', 'span')
  // The stages behind take the parts as they were cut.
  const part = Object.keys((span ?? {}) as JsonObject).find((field) => field !== 'range')
  if (stage !== 'slice' && part !== undefined) return texts.foreign(`span.${part}`, stage as string)
  return stage === 'slice' && [item, span, fix, end].every((one) => one === undefined) ? texts.itemMissing : null
}

function runReview($: EngineInterface, call: Call, lists: OrderLists): Promise<Outcome | Passable> {
  const { stage, fix, end } = call.input
  if (end !== undefined) return endStage($, call)
  if (fix !== undefined) return readFix($, call)
  return stage === 'final' ? orderFinal($, call, lists) : orderReaders($, call, lists)
}
