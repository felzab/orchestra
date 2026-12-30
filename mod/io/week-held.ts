// What the week holds back, and whether this conversation was told of it.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/work.ts'
import { hasRoomForCheck, type WeekHold } from '../core/week-stop.ts'
import { weekTexts } from '../text/week.ts'
import { readHold } from './usage.ts'

/**
 * Why no agent may start at the person's share of the week, or `null`. A `check` of a work that is built to its end may start up
 * to two points above the stop, never at 100.
 */
export async function whyHeld($: EngineInterface, work: Work, who: 'check' | 'agent'): Promise<string | null> {
  const hold = await readHold($, work)
  if (hold === null) return null
  if (who === 'check' && hasRoomForCheck(hold)) return null
  if (await wasTold($, hold)) return weekTexts.stillHeld(hold)
  await noteTold($, hold)
  return weekTexts.held(work.name, hold)
}

const toldStop = { plugin: 'orchestra', key: 'toldStop' } as const

/** Whether this conversation had the message on this stop, since the week last held nothing. */
export async function wasTold($: EngineInterface, { stop }: WeekHold): Promise<boolean> {
  return (await $.state.get(toldStop)).value === stop
}

/** Without a hold it is forgotten: a new week, and one that the person had set back to full, need the message anew. */
export async function noteTold($: EngineInterface, hold: WeekHold | null): Promise<void> {
  await $.state.set(toldStop, hold?.stop ?? null)
}
