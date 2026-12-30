// The stop at the person's share of the week, and the going on after it, or after the five-hour limit while they are away.
import type { EngineInterface, SessionMeasureInput, TurnCompleteInput, TurnStartInput } from 'claude-code'
import { findFullWindow, goOnBy } from '../io/away.ts'
import { orFault } from '../io/fault.ts'
import { readSettings } from '../io/settings.ts'
import { findOwnWork } from '../io/store.ts'
import { tellModel } from '../io/tell-model.ts'
import { readStand } from '../io/usage.ts'
import { noteTold, wasTold } from '../io/week-held.ts'
import { awayTexts } from '../text/away.ts'
import { weekTexts } from '../text/week.ts'

/**
 * Run where a window of the account's has moved, in a conversation that is offered the tools: tells Claude once to stop building.
 * A row that is added goes out with the next request of the turn, behind the results of its calls.
 */
export async function noteWeek($: EngineInterface, { rateLimits }: SessionMeasureInput): Promise<void> {
  if (!rateLimits.some(({ kind }) => kind === 'seven_day')) return
  const work = await findOwnWork($)
  if (work === null || work.stoppedAt !== null) return
  const stand = await readStand($, work)
  if (stand === null || !stand.isHeld || stand.share < stand.stop || (await wasTold($, stand))) return
  const { deny } = await tellModel($, weekTexts.stopBuilding(work.name, stand))
  if (deny === undefined) await noteTold($, stand)
}

/**
 * How long after a reset it goes on. This computer's clock may be ahead of Anthropic's, and at the five hours Claude Code itself
 * goes on in a terminal up to two minutes behind the reset, also where a prompt of a mod came first (docs/platform.md, D12).
 */
const margin = 5 * 60_000
const minute = 60_000

/** What waits for a reset. It ends with this copy of the program, and nothing then goes on by itself. */
let waiting: { readonly cancel: () => void } | null = null

/**
 * Runs `goOn` once the computer's clock has passed the reset. The clock is looked at each minute, since a timer of hours or days
 * can stand still while the computer sleeps: so it goes on after a reset that was slept through too.
 */
async function waitUntil($: EngineInterface, resetsAt: string, event: string, goOn: () => Promise<void>): Promise<void> {
  // Where the clock is far ahead, the turn that came too early ends behind the time named: it tries again a margin later.
  const from = Math.max(Date.parse(resetsAt), await $.clock.now()) + margin
  const mine = $.clock.every(minute, () => {
    void orFault($, { event }, async () => {
      const now = await $.clock.now()
      if (now < from || waiting !== mine) return
      mine.cancel()
      await goOn()
    })
  })
  waiting = mine
}

/** The turn that began last, which may still run as the reset has passed. */
let turn = ''
export function noteTurn({ agentId, turnId }: TurnStartInput): void {
  if (agentId === undefined) turn = turnId
}

/**
 * Run at the end of each turn: begins to wait for the reset. At that of the week `goOn` asks whether the person lets the work go
 * on by itself. At that of the five hours, which ends a turn by an error, their being away then says so.
 */
export async function waitForReset($: EngineInterface, { agentId, reason }: TurnCompleteInput): Promise<void> {
  if (agentId !== undefined) return
  waiting?.cancel()
  waiting = null
  const work = await findOwnWork($)
  if (work === null || work.stoppedAt !== null) return
  const stand = await readStand($, work)
  if (stand?.isHeld === true) {
    if (stand.resetsAt !== null) await waitUntil($, stand.resetsAt, 'week.reset', () => goOn($))
    return
  }
  const { resetsAt } = (reason === 'answer' ? undefined : await findFullWindow($)) ?? {}
  if (resetsAt === undefined) return
  const last = turn
  await waitUntil($, resetsAt, 'limit.reset', async () => {
    if (turn === last) await goOnAlone($)
  })
}

/** Begins a turn once the five hours have begun anew, where the person is still away. */
async function goOnAlone($: EngineInterface): Promise<void> {
  const work = await findOwnWork($)
  if (work === null || work.stoppedAt !== null || work.awaySince === null) return
  await goOnBy($, awayTexts.alone)
}

/**
 * Begins a turn that goes on with the work in the new week. Whether the week still holds is not asked: the first reply of that
 * turn brings the new figure.
 */
async function goOn($: EngineInterface): Promise<void> {
  // The wait outlives a clear, behind which this conversation holds no work.
  const work = await findOwnWork($)
  if (work === null || work.stoppedAt !== null) return
  // Asked only now, since they may change it until then, also in another conversation.
  if (!(await readSettings($, work.folder, work)).values.continueAfterReset) return
  await goOnBy($, weekTexts.begun)
}
