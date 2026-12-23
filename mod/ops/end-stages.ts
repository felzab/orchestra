// A stage of the review that stands open keeps its session open, so that no copy of the project is left behind.
import type { EngineInterface } from 'claude-code'
import type { EndFacts, EndPart } from '../core/types.ts'
import { nameOf } from '../io/frozen-copy.ts'
import { askAboutStages } from '../text/end-parts.ts'
import { frozenTexts } from '../text/frozen-copy.ts'

export function stageParts(_$: EngineInterface): readonly EndPart[] {
  return [{ kind: 'bar', name: askAboutStages, ask: (facts) => Promise.resolve(askStages(facts)) }]
}

/** Behind a recorded end nobody can close one any more, so then it keeps nothing open. */
function askStages({ session }: EndFacts): string | null {
  const open = (session.stages ?? []).filter(({ endedAt }) => endedAt === undefined)
  return session.end !== null || open.length === 0
    ? null
    : frozenTexts.sessionStaysOpen(session.name, open.map(nameOf))
}
