// The stop at the person's share of the week, and the going on after it.
import type { EngineInterface, SessionMeasureInput, TurnCompleteInput } from 'claude-code'
import { orFault } from '../io/fault.ts'
import { readSettings } from '../io/settings.ts'
import { findOwnWork } from '../io/store.ts'
import { tellModel } from '../io/tell-model.ts'
import { readStand } from '../io/usage.ts'
import { noteTold, wasTold } from '../io/week-held.ts'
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

/** How long after the reset it goes on, since this computer's clock may be ahead of Anthropic's. */
const margin = 60_000

/** The one timer. It ends with this copy of the program, and nothing then goes on by itself. */
let timer: { readonly cancel: () => void } | null = null

/** Run at the end of each turn: sets the timer that goes on after the reset, where the person lets the work go on by itself. */
export async function waitForReset($: EngineInterface, { agentId }: TurnCompleteInput): Promise<void> {
  if (agentId !== undefined) return
  timer?.cancel()
  timer = null
  const work = await findOwnWork($)
  if (work === null || work.stoppedAt !== null) return
  const stand = await readStand($, work)
  if (stand === null || !stand.isHeld || !stand.continueAfterReset || stand.untilReset === null) return
  const conversation = await $.session.id()
  timer = $.clock.after(stand.untilReset + margin, () => {
    timer = null
    void orFault($, { event: 'week.reset' }, () => goOn($, conversation))
  })
}

/**
 * Begins a turn that goes on with the work. Whether the week still holds is not asked: the first reply of that turn brings the
 * new figure.
 */
async function goOn($: EngineInterface, conversation: string): Promise<void> {
  // A timer outlives a clear, after which the same program serves another conversation.
  if ((await $.session.id()) !== conversation) return
  const work = await findOwnWork($)
  if (work === null || work.stoppedAt !== null) return
  // They may have changed it in another conversation since.
  if (!(await readSettings($, work.folder, work)).values.continueAfterReset) return
  await $.prompt.submit({ text: weekTexts.begun })
}
