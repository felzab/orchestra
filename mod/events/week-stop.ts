// The stop at the person's share of the week, as a turn's end and a conversation that builds by itself meet it, and the
// timer that goes on after the reset.
import type { EngineInterface } from 'claude-code'
import { heldStarts, liesStill } from '../core/due.ts'
import type { Scope } from '../core/types.ts'
import { findLiveSession, type Live } from '../io/at-hand.ts'
import { tellWhileAway } from '../io/away.ts'
import { readSettings } from '../io/config.ts'
import { readDue } from '../io/due.ts'
import { orFault } from '../io/fault.ts'
import { makeScope } from '../io/scope.ts'
import { tellModel } from '../io/tell-model.ts'
import { noteTold, readTold } from '../io/told.ts'
import { noteStand, readStand, untilReset } from '../io/week-held.ts'
import { findMessage, wasStopped } from '../io/week-message.ts'
import { dueTexts } from '../text/due.ts'
import { goOnStep, weekStopTexts } from '../text/week-stop.ts'

/** How long after the reset it goes on, since this computer's clock may be ahead of Anthropic's. */
const margin = 60_000

/**
 * Run after every turn of the main conversation. It gives the text on the stop, or `null`, and always `null` where the
 * turn did not end with an answer, since nothing is said then: at the limit itself, where every turn fails, a person who
 * is away is notified and no more. What it notes counts as told only once the text went in: `noteTurnEnd`
 * takes the note back otherwise.
 *
 * At or above the stop the message on it comes once no agent runs, once for each reset of the week and each stop, since a
 * person who raised theirs has to hear of the new one. It comes once more where the session was to go on by itself after the
 * reset and cannot, and where it can after all. Where the week began anew before the message came, one text says that the
 * work waits for the person. None comes where no agent waits to start.
 */
export async function weekLine(
  $: EngineInterface,
  scope: Scope,
  live: Live,
  isAnswered: boolean,
): Promise<string | null> {
  const stand = await readStand($, scope)
  timer?.cancel()
  timer = null
  const isReached = stand !== null && stand.share >= stand.stop
  if (stand === null || !(isReached || stand.isHeld)) return null
  await noteStand($, stand)
  const wait = isReached ? await untilReset($, stand.resetsAt) : null
  if (wait !== null) setTimer($, scope.place.conversation, wait)

  const { week: before } = await readTold($)
  // What was said of an earlier week says nothing of this one.
  const told = before.filter(({ said, resetsAt }) => !isReached || (said !== 'waits' && resetsAt === stand.resetsAt))
  if (told.length < before.length) await noteTold($, { week: told })
  const isAtLimit = stand.isHeld && stand.share >= 100
  if (!isAnswered && !isAtLimit) return null
  const found = await findMessage($, scope, live, { stand, isNear: wait !== null, told })
  if (found === null) return null
  if (stand.isHeld) await tellWhileAway($, scope, 'week', weekStopTexts.phone(live.work, stand, stand.continueAfterReset && wait !== null))
  if (!isAnswered) return null
  await noteTold($, { week: found.told })
  return weekStopTexts.passOn(found.message, stand)
}

/**
 * Run where a window of the account's has moved, which Claude Code says of itself with the reply that brought it. At or
 * above the stop the conversation hears the message on the stop while its turn still runs, since nothing it does asks the
 * week. A row of the conversation goes out with the next request of the turn, behind the results of its calls
 * (`SessionAppendArgs` in Claude Code's declarations). It counts as told as at a turn's end, so that neither says it again.
 */
export async function stopBuilding($: EngineInterface, scope: Scope): Promise<void> {
  const stand = await readStand($, scope)
  if (stand === null || !stand.isHeld || stand.share < stand.stop) return
  const live = await findLiveSession($, scope)
  if (live === null) return
  const { week: told } = await readTold($)
  const isNear = (await untilReset($, stand.resetsAt)) !== null
  const found = await findMessage($, scope, live, { stand, isNear, told, isTurnRunning: true })
  if (found === null) return
  const text = weekStopTexts.stopBuilding(found.message, stand)
  const { deny } = await tellModel($, text)
  if (deny !== undefined) return
  await noteTold($, { week: found.told })
  await tellWhileAway($, scope, 'week', weekStopTexts.phone(live.work, stand, stand.continueAfterReset && isNear))
}

// The timer

/** The one timer. It ends with this copy of the program, and nothing then goes on by itself. */
let timer: { readonly cancel: () => void } | null = null

/** Set whatever `continueAfterReset` says, since the person may turn it on until then. */
function setTimer($: EngineInterface, conversation: string, wait: number): void {
  timer = $.clock.after(wait + margin, () => {
    timer = null
    void goOn($, conversation)
  })
}

/**
 * Begins a turn that sends out what waited, where the conversation the timer was set in still holds the folder, the
 * person lets it go on by itself and has not stopped it, and something is left to start. Whether the week holds is not
 * asked: that turn's first reply brings the new figure, and each start is judged by it.
 */
async function goOn($: EngineInterface, conversation: string): Promise<void> {
  // The signal of the turn's end that set the timer says nothing of this.
  const { signal } = new AbortController()
  await orFault($, { event: 'week.reset', signal }, goOnStep, async () => {
    const scope = await makeScope($, { signal, budget: { remainingMs: 40_000 } })
    // A timer outlives a clear, after which the same program serves another conversation.
    if (scope.place.conversation !== conversation) return
    const live = await findLiveSession($, scope)
    if (live === null || live.session.stoppedAt !== null) return
    if ((await readSettings($, scope)).inForce.continueAfterReset.value !== true) return
    const facts = await readDue($, scope, live)
    const starts = heldStarts(facts)
    const isAlone = liesStill(facts)
    if (starts.length === 0 && !isAlone && !(await wasStopped($))) return
    await $.prompt.submit({ text: weekStopTexts.begun(starts, isAlone ? dueTexts.alone : starts.length === 0 ? weekStopTexts.goOn : null) })
  })
}
