// The stop at the person's share of the week, and the going on after the five-hour limit while they are away.
import type { EngineInterface, SessionMeasureInput, TurnCompleteInput, TurnStartInput } from 'claude-code'
import { findFullWindow, goOnBy } from '../io/away.ts'
import { orFault } from '../io/fault.ts'
import { findOwnWork } from '../io/store.ts'
import { tellModel } from '../io/tell-model.ts'
import { readHold } from '../io/usage.ts'
import { noteTold, wasTold } from '../io/week-held.ts'
import { awayTexts } from '../text/away.ts'
import { weekTexts } from '../text/week.ts'

/**
 * Run where a window of the account's has moved: tells Claude once to stop building, where this conversation holds a work. A row
 * that is added goes out with the next request of the turn, behind the results of its calls.
 */
export async function noteWeek($: EngineInterface, { rateLimits }: SessionMeasureInput): Promise<void> {
  if (!rateLimits.some(({ kind }) => kind === 'seven_day')) return
  const work = await findOwnWork($)
  if (work === null || work.stoppedAt !== null) return
  const hold = await readHold($, work)
  if (hold === null) return noteTold($, null)
  if (await wasTold($, hold)) return
  const { deny } = await tellModel($, weekTexts.stopBuilding(work.name, hold))
  if (deny === undefined) await noteTold($, hold)
}

/**
 * How long after the reset it goes on. This computer's clock may be ahead of Anthropic's, and in a terminal Claude Code itself
 * goes on up to two minutes behind the reset, also where a prompt of a mod came first (docs/platform.md, D12).
 */
const margin = 5 * 60_000
const minute = 60_000

/** What waits for the reset. It ends with this copy of the program, and nothing then goes on by itself. */
let waiting: { readonly cancel: () => void } | null = null

/** The turn that began last, which may still run as the reset has passed. */
let turn = ''
export function noteTurn({ agentId, turnId }: TurnStartInput): void {
  if (agentId === undefined) turn = turnId
}

/**
 * Run at the end of each turn. One that the limit of five hours ended goes on once the computer's clock has passed the reset,
 * where the person is still away and nothing else began since. The clock is looked at each minute, since a timer of hours can
 * stand still while the computer sleeps: so it goes on after a reset that was slept through too.
 */
export async function waitForReset($: EngineInterface, { agentId, reason }: TurnCompleteInput): Promise<void> {
  if (agentId !== undefined) return
  waiting?.cancel()
  waiting = null
  if (reason === 'answer') return
  const work = await findOwnWork($)
  if (work === null || work.stoppedAt !== null || (await readHold($, work)) !== null) return
  const resetsAt = (await findFullWindow($))?.resetsAt
  if (resetsAt === undefined) return
  // Where the clock is far ahead, the turn that came too early ends behind the time named: it tries again a margin later.
  const from = Math.max(Date.parse(resetsAt), await $.clock.now()) + margin
  const last = turn
  const mine = $.clock.every(minute, () => {
    void orFault($, { event: 'limit.reset' }, async () => {
      const now = await $.clock.now()
      if (now < from || waiting !== mine) return
      mine.cancel()
      if (turn === last) await goOnAlone($)
    })
  })
  waiting = mine
}

/** Begins a turn once the five hours have begun anew, where the person is still away. */
async function goOnAlone($: EngineInterface): Promise<void> {
  const work = await findOwnWork($)
  if (work === null || work.stoppedAt !== null || work.awaySince === null) return
  await goOnBy($, awayTexts.alone)
}
