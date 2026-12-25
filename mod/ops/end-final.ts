// The final reading of a work, and what the person reads of the whole of it.
import type { EngineInterface } from 'claude-code'
import { findStage, type Ordered } from '../core/covered.ts'
import type { EndFacts, EndPart } from '../core/types.ts'
import { FileShut, readStand } from '../io/readings.ts'
import { nameFile } from '../io/work.ts'
import { coveredTexts } from '../text/covered.ts'
import { askAboutFinal, finalTexts as texts } from '../text/final.ts'
import { holdsAll, whyNoFinal } from './review-final.ts'

export function finalParts($: EngineInterface): readonly EndPart[] {
  return [{ kind: 'bar', name: askAboutFinal, ask: (facts) => askFinal($, facts) }]
}

/** Behind a recorded end nobody can read any more, so then it keeps nothing open. */
async function askFinal($: EngineInterface, { call, folder, session, next }: EndFacts): Promise<string | null> {
  if (session.end !== null || next !== null) return null
  try {
    const stand = await readStand($, folder)
    if ((await whyNoFinal($, call, stand)) !== null) return null
    const ordered: Ordered[] = []
    for (const one of stand.ordered) {
      const isOwn = one.stage.stage === 'final' && stand.session.stages?.includes(one.stage) === true
      if (isOwn && (await holdsAll($, call, stand, one.stage.commit))) ordered.push(one)
    }
    const found = findStage('final', [], { readings: stand.readings, ordered })
    if ('read' in found) return null
    return coveredTexts.stays(session.name, [found.gap.kind === 'waits' ? coveredTexts.gap(found.gap, { by: '' }) : texts.unread])
  } catch (error) {
    if (error instanceof FileShut) return coveredTexts.stays(session.name, [nameFile(error.file)])
    throw error
  }
}

/** The part of the handback on everything the person asked for, or `null` where the work goes on. */
export function describeWishes(_$: EngineInterface, _facts: EndFacts): Promise<string | null> {
  return Promise.resolve(null)
}

/** The part of the handback with the figures of the work, or `null`. It is not asked for where one paragraph said it all. */
export function describeFigures(_$: EngineInterface, _facts: EndFacts): Promise<string | null> {
  return Promise.resolve(null)
}
