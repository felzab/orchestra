// What follows once a conversation has taken a work with an open session.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'
import { noteWeek } from '../io/week-log.ts'
import { setWindow } from '../io/window.ts'

/** It waits for no first reading of the week: where there is none yet, no line is written. */
export async function tookWork($: EngineInterface, scope: Scope): Promise<void> {
  await setWindow($, scope)
  await noteWeek($, scope, 'start')
}
