// What the week holds back, and whether this conversation was told of it.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/work.ts'
import { hasRoomForCheck, type WeekStand } from '../core/week-stop.ts'
import { momentOf, weekTexts } from '../text/week.ts'
import { readStand } from './usage.ts'

/**
 * Why no agent may start at the person's share of the week, or `null`. A `check` of a work that is built to its end may start up
 * to two points above the stop, never at 100.
 */
export async function whyHeld($: EngineInterface, work: Work, who: 'check' | 'agent'): Promise<string | null> {
  const stand = await readStand($, work)
  if (stand === null || !stand.isHeld) return null
  if (stand.share < stand.stop) return weekTexts.waits
  if (who === 'check' && hasRoomForCheck(stand)) return null
  if (await wasTold($, stand)) return weekTexts.stillHeld(stand)
  await noteTold($, stand)
  return weekTexts.held(work.name, stand)
}

const toldWeek = { plugin: 'orchestra', key: 'toldWeek' } as const

/**
 * What the message on the stop hangs on: a new week, another stop, and a reset too far ahead to go on by itself after it, which
 * comes nearer, each need it anew. The share alone does not.
 */
const keyOf = ({ stop, resetsAt, continueAfterReset, untilReset }: WeekStand): string =>
  [stop, resetsAt === null ? '' : momentOf(resetsAt), continueAfterReset && untilReset === null ? 'far' : ''].join(' ')

/** Whether this conversation had the message on the stop as the week stands now. */
export async function wasTold($: EngineInterface, stand: WeekStand): Promise<boolean> {
  return (await $.state.get(toldWeek)).value === keyOf(stand)
}

export async function noteTold($: EngineInterface, stand: WeekStand): Promise<void> {
  await $.state.set(toldWeek, keyOf(stand))
}
