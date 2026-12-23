// What has to be read before a session ends, and what nobody read.
import type { EngineInterface } from 'claude-code'
import type { EndFacts, EndPart } from '../core/types.ts'

export function reviewParts(_$: EngineInterface): readonly EndPart[] {
  return []
}

/** The part of the handback on what nobody read, or `null` where all was. */
export function describeUnread(_$: EngineInterface, _facts: EndFacts): Promise<string | null> {
  return Promise.resolve(null)
}
