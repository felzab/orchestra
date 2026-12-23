// A stage of the review that stands open keeps its session open.
import type { EngineInterface } from 'claude-code'
import type { EndPart } from '../core/types.ts'
import { askAboutStages } from '../text/end-parts.ts'

export function stageParts(_$: EngineInterface): readonly EndPart[] {
  return [{ kind: 'bar', name: askAboutStages, ask: () => Promise.resolve(null) }]
}
