// What `end` asks, prints and does beside its own work. A later session fills a file of its own that stands here already.
import type { EngineInterface } from 'claude-code'
import type { EndPart, EndStep } from '../core/types.ts'
import { noteParts } from './end-note.ts'
import { planParts } from './end-plan.ts'
import { readingParts } from './end-reading.ts'
import { waitingSteps } from './end-waiting.ts'
import { weekStopParts } from './end-week-stop.ts'
import { weekSteps } from './end-week.ts'
import { windowSteps } from './end-window.ts'
import { handbackParts } from './handback.ts'

export function endParts($: EngineInterface): readonly EndPart[] {
  return [...planParts($), ...noteParts($), ...readingParts($), ...handbackParts($), ...weekStopParts($)]
}

export function stepsBehindEnd($: EngineInterface): readonly EndStep[] {
  return [...waitingSteps($), ...weekSteps($), ...windowSteps($)]
}
