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
import { opening, weekTexts } from '../text/week.ts'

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

/** How long after the reset of the week it goes on, since this computer's clock may be ahead of Anthropic's. */
const margin = 60_000
/**
 * And after that of the five hours. In a terminal Claude Code goes on by itself up to two minutes behind it, also where a prompt
 * of a mod came first, so that one waits longer and comes only where no turn has begun since (docs/platform.md, D12).
 */
const marginAtLimit = 5 * 60_000

/** The one timer. It ends with this copy of the program, and nothing then goes on by itself. */
let timer: { readonly cancel: () => void } | null = null

/** The turn that began last, which may still run as the timer fires. */
let turn = ''
export function noteTurn({ agentId, turnId }: TurnStartInput): void {
  if (agentId === undefined) turn = turnId
}

/**
 * Run at the end of each turn: sets the timer for the reset. At that of the week `goOn` asks whether the person lets the work go
 * on by itself. At that of the five hours, which ends a turn by an error, their being away then says so.
 */
export async function waitForReset($: EngineInterface, { agentId, reason }: TurnCompleteInput): Promise<void> {
  if (agentId !== undefined) return
  timer?.cancel()
  timer = null
  const work = await findOwnWork($)
  if (work === null || work.stoppedAt !== null) return
  const conversation = await $.session.id()
  const stand = await readStand($, work)
  if (stand?.isHeld === true) {
    if (stand.untilReset === null) return
    timer = $.clock.after(stand.untilReset + margin, () => {
      timer = null
      void orFault($, { event: 'week.reset' }, () => goOn($, conversation))
    })
    return
  }
  const { resetsAt } = (reason === 'answer' ? undefined : await findFullWindow($)) ?? {}
  if (resetsAt === undefined) return
  const last = turn
  timer = $.clock.after(Math.max(0, Date.parse(resetsAt) - (await $.clock.now())) + marginAtLimit, () => {
    timer = null
    if (turn === last) void orFault($, { event: 'limit.reset' }, () => goOnAlone($, conversation))
  })
}

/** Begins a turn once the five hours have begun anew, where the person is still away. */
async function goOnAlone($: EngineInterface, conversation: string): Promise<void> {
  if ((await $.session.id()) !== conversation) return
  const work = await findOwnWork($)
  if (work === null || work.stoppedAt !== null || work.awaySince === null) return
  await goOnBy($, { text: `${opening} ${awayTexts.alone}` })
}

/**
 * Begins a turn that goes on with the work in the new week. Whether the week still holds is not asked: the first reply of that
 * turn brings the new figure.
 */
async function goOn($: EngineInterface, conversation: string): Promise<void> {
  // A timer outlives a clear, after which the same program serves another conversation.
  if ((await $.session.id()) !== conversation) return
  const work = await findOwnWork($)
  if (work === null || work.stoppedAt !== null) return
  // Asked only now, since they may change it until then, also in another conversation.
  if (!(await readSettings($, work.folder, work)).values.continueAfterReset) return
  await goOnBy($, { text: weekTexts.begun })
}
