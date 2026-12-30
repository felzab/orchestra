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

const toldWeek = { plugin: 'orchestra', key: 'toldWeek' } as const

/** What the message on the stop hangs on, to the minute: a new week and another stop each need it anew. The share alone does not. */
const keyOf = ({ stop, resetsAt }: WeekHold): string =>
  [stop, ...(resetsAt === null ? [] : [Math.round(Date.parse(resetsAt) / 60_000)])].join(' ')

/** Whether this conversation had the message on the stop as the week stands now. */
export async function wasTold($: EngineInterface, hold: WeekHold): Promise<boolean> {
  return (await $.state.get(toldWeek)).value === keyOf(hold)
}

/** Without a hold it is forgotten: a week that the person had set back to full needs the message anew at the same stop. */
export async function noteTold($: EngineInterface, hold: WeekHold | null): Promise<void> {
  await $.state.set(toldWeek, hold === null ? null : keyOf(hold))
}
