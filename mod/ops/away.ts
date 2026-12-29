// Counts the person as away, or as back. The button above the message box and the two commands each call one of these, and
// nothing else does: no word of theirs is read for it. What follows from it is done in mod/events/.
import type { EngineInterface } from 'claude-code'
import { logFolder, workFile } from '../core/paths.ts'
import { asLogLine, asWork, isOfKind } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Call, InputSchema, Operation, Outcome } from '../core/types.ts'
import { type AtHand, readAtHand } from '../io/at-hand.ts'
import { endAway } from '../io/away.ts'
import { logLine } from '../io/log.ts'
import { changeJson, readLines } from '../io/store.ts'
import { tellModel } from '../io/tell-model.ts'
import { readStand, untilReset } from '../io/week-held.ts'
import { endUnreadable, endUnwritten, ran, step } from '../io/work.ts'
import { awaySteps, awayTexts } from '../text/away.ts'
import { findWay } from './end-check.ts'
import { attempt } from './sections.ts'

const noFields: InputSchema = { type: 'object', properties: {}, additionalProperties: false }

export function away($: EngineInterface): Operation {
  return {
    name: 'away',
    summary: 'Counts the person as away: the work goes on, and questions wait until they are back',
    input: noFields,
    callers: ['person'],
    changes: 'outside the work',
    handler: (call) => leave($, call),
  }
}

export function back($: EngineInterface): Operation {
  return {
    name: 'back',
    summary: 'Counts the person as back, and names what waited for them',
    input: noFields,
    callers: ['person'],
    changes: 'outside the work',
    handler: (call) => comeBack($, call),
  }
}

async function leave($: EngineInterface, call: Call): Promise<Outcome> {
  const found = await findWork($, call)
  if (found.kind !== 'found') return found
  const { folder, work, session } = found
  if (work.end !== null) return nothingHere

  const { value: mode } = await $.state.get({ plugin: 'engine', key: 'mode' })
  // A prompt of the person's sets both, the second as `null`, and neither the button nor a command raises one. So before the
  // first prompt nothing is known, and after it a missing `hearsClassic` says that Claude Code passes orchestra over.
  const { value: waits } = await $.state.get({ plugin: 'orchestra', key: 'waitsForPerson' })
  const { value: hearsPrompts = waits === undefined } = await $.state.get({ plugin: 'orchestra', key: 'hearsClassic' })
  const { items } = await readLines($, logFolder(folder), asLogLine)
  const isFirst = !items.some((line) => isOfKind(line, 'away') && line.isOn)
  const now = timeAt(await $.clock.now())
  // An absence that goes on keeps its beginning, so that what came before this call is named at its end too.
  const written = await step(awaySteps.write, () =>
    changeJson($, call, workFile(folder), asWork, (old) =>
      old === null ? null : { away: { since: now, ...old.away } },
    ),
  )
  const unwritten = endUnwritten(written)
  if (unwritten !== null) return unwritten
  const unlogged = endUnwritten(await logLine($, call, 'away', { isOn: true }))
  const untold = await tell($, call, 'away', awayTexts.hasLeft)
  const runs = session !== null && session.stoppedAt === null
  const plainly = session?.branch === null ? awayTexts.goesOnKept : awayTexts.goesOn
  const week = await readWeek($, call)
  const stands = session === null ? awayTexts.goesOnBetween : awayTexts.goesOnStopped
  return ran([
    runs ? (week ?? plainly) : stands,
    hearsPrompts ? awayTexts.held : awayTexts.heldQuestions,
    awayTexts.endsBy,
    runs ? (awayTexts.modes[mode ?? ''] ?? null) : null,
    isFirst && session !== null ? awayTexts.phone[await findWay($)] : null,
    unlogged?.text ?? null,
    untold,
  ])
}

/** The end of the work ends no absence, since what follows it may still ask. So the way back is open behind it too. */
async function comeBack($: EngineInterface, call: Call): Promise<Outcome> {
  const found = await findWork($, call)
  if (found.kind !== 'found') return found
  const { folder, work } = found
  const absence = work.away
  if (absence === undefined) return ran([awayTexts.notAway])
  const waited = await step(awaySteps.endAway, () => endAway($, call, folder, absence))
  return ran([waited, await tell($, call, 'back', awayTexts.isBack)])
}

const nothingHere: Outcome = { kind: 'failed', text: awayTexts.noWork }

/** The work this conversation holds, or the answer where it holds none. */
async function findWork($: EngineInterface, call: Call): Promise<Extract<AtHand, { kind: 'found' }> | Outcome> {
  const found = await step(awaySteps.readWork, () => readAtHand($, call, 'anyones'))
  if (found.kind === 'unreadable') return endUnreadable(found.file)
  if (found.kind !== 'found') return nothingHere
  const { conversation, title, work } = found.held
  if (conversation === call.place.conversation) return found
  return found.work.end === null ? { kind: 'failed', text: awayTexts.elsewhere(work, title) } : nothingHere
}

/**
 * Has the button drawn anew, and tells Claude, which reads it with its next request, also within a turn that runs. It gives
 * the sentence on a fault, or `null`: the record is written by now, and what waits for the person is held by that alone.
 */
async function tell($: EngineInterface, call: Call, operation: string, text: string): Promise<string | null> {
  $.ui.invalidate('ui.render')
  return (await attempt($, call, operation, awaySteps.tellClaude, () => tellModel($, text))).fault
}

/**
 * What is said at the weekly stop, or `null`. Once the week has begun anew, the person's leaving is their word to go on, as
 * a message of theirs is.
 */
async function readWeek($: EngineInterface, call: Call): Promise<string | null> {
  const stand = await readStand($, call)
  if (stand?.isHeld !== true) return null
  if (stand.share < stand.stop) {
    await $.state.set({ plugin: 'orchestra', key: 'waitsForPerson' }, null)
    return null
  }
  const { resetsAt, continueAfterReset } = stand
  return awayTexts.goesOnHeld(resetsAt, continueAfterReset && (await untilReset($, resetsAt)) !== null)
}
