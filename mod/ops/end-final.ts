// The final reading of a work, and what the person reads of the whole of it.
import type { EngineInterface } from 'claude-code'
import type { EndFacts, EndPart } from '../core/types.ts'

export function finalParts(_$: EngineInterface): readonly EndPart[] {
  return []
}

/** The part of the handback on everything the person asked for, or `null` where the work goes on. */
export function describeWishes(_$: EngineInterface, _facts: EndFacts): Promise<string | null> {
  return Promise.resolve(null)
}

/** The part of the handback with the figures of the work, or `null`. It is not asked for where one paragraph said it all. */
export function describeFigures(_$: EngineInterface, _facts: EndFacts): Promise<string | null> {
  return Promise.resolve(null)
}
