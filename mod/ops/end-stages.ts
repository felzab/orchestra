// A stage of the review that stands open keeps its session open.
import type { EngineInterface } from 'claude-code'
import type { EndPart } from '../core/types.ts'

export function stageParts(_$: EngineInterface): readonly EndPart[] {
  return []
}
