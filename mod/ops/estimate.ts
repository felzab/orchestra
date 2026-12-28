// Says when the work at hand is likely to end and what it takes of the week, from measured figures alone.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import type { Session } from '../core/records.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'
import { goesOnByItself } from '../events/week-stop.ts'
import { look } from '../io/holder.ts'
import { readStand } from '../io/week-held.ts'
import { nameFile, ran } from '../io/work.ts'
import { estimateTexts, type Hold } from '../text/estimate.ts'
import { statusTexts } from '../text/status.ts'
import { noteByHand } from '../text/work.ts'
import { sayStand } from './end-check.ts'
import { type CheckStand, findCheckStand, isCheckOut, readRecords, type Records, sayEnd, sayWeek } from './likely-end.ts'
import { tellFault } from './sections.ts'

export function estimate($: EngineInterface): Operation {
  return {
    name: 'estimate',
    summary: 'Says how far the work is, when it is likely to end and what it takes of the week',
    input: { type: 'object', properties: {}, additionalProperties: false },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: (call) => runEstimate($, call),
    byHand: ['Say that there is no computed end, and give no figure from memory.', noteByHand],
  }
}

/** It reads the work that stands in the folder, whichever conversation holds it, since it changes nothing. */
async function runEstimate($: EngineInterface, call: Call): Promise<Outcome> {
  const failed = (text: string): Outcome => ({ kind: 'failed', text })
  const read = await readRecords($, call)
  if (read.kind === 'unreadable') return failed(read.files.map(nameFile).join('\n'))
  if (read.kind === 'noWork') {
    const { name, end } = read.ended ?? { name: '', end: null }
    return failed(end === null ? statusTexts.noWork : statusTexts.workEnded(name, end.at))
  }
  const { records } = read
  const isHere = await isAtHand($, call)
  const isPerson = call.caller === 'person'
  const beside = isPerson && !isHere ? estimateTexts.notFromHere : null
  const session = findOpenSession(records.work)
  if (session === null) return ran([estimateTexts.noSession, isPerson ? null : estimateTexts.noOwnTime, beside])
  const [stand, end, week] = await Promise.all([
    sayStand($, call.place, records.work),
    endOrHold($, call, records, session, isHere),
    sayWeek($, call.place.roots, records, session),
  ])
  return ran([stand, end, week, beside])
}

async function isAtHand($: EngineInterface, call: Call): Promise<boolean> {
  return (await look($, call)).kind === 'holds'
}

/** The end, or what holds it back: whoever checks the work is an agent too, until they are out. */
async function endOrHold($: EngineInterface, call: Call, records: Records, session: Session, isHere: boolean): Promise<string> {
  const check = await findCheckStand($, call.place, records, session)
  const hold = session.stoppedAt === null ? await findHold($, call, { records, session, check, isHere }) : { kind: 'stopped' as const }
  if (hold !== null) return estimateTexts.noEndNow(hold)
  // Behind the command that a person types where the work goes on, Claude has the next turn.
  const byPerson = isHere ? 'claudeNext' : 'askThere'
  return sayEnd($, call.place.roots, session, check, call.caller === 'person' ? byPerson : 'claude')
}

interface Held {
  readonly records: Records
  readonly session: Session
  readonly check: CheckStand
  readonly isHere: boolean
}

/** What of the week holds back whoever is still to check the work, or `null` where nothing does. */
async function findHold($: EngineInterface, call: Call, { records, session, check, isHere }: Held): Promise<Hold | null> {
  const week = isCheckOut(records, session, check) ? null : await readStand($, call)
  if (week?.isHeld !== true) return null
  if (week.share < week.stop) return { kind: 'anew' }
  return isHere ? { kind: 'week', resetsAt: week.resetsAt, goesOn: await goesOnByItself($, week) } : { kind: 'elsewhere' }
}

/**
 * The end in one sentence, as `status` names it, or `null` where there is none to name: before the check of a small work, while
 * a stop holds the work, which `status` says itself, and where a record cannot be read.
 */
async function endInOneLine($: EngineInterface, call: Call): Promise<string | null> {
  const read = await readRecords($, call)
  if (read.kind !== 'read') return null
  const { records } = read
  const session = findOpenSession(records.work)
  if (session === null || session.stoppedAt !== null) return null
  const check = await findCheckStand($, call.place, records, session)
  if (check.sentAt === null && !check.isLarge) return null
  const isHere = await isAtHand($, call)
  if ((await findHold($, call, { records, session, check, isHere })) !== null) return null
  return sayEnd($, call.place.roots, session, check, call.caller !== 'person' ? 'claude' : isHere ? 'askHere' : 'askThere')
}

/** The same beside what an operation answers, which a fault in it costs nothing else. */
export async function endBeside($: EngineInterface, call: Call, operation: string): Promise<string | null> {
  try {
    return await endInOneLine($, call)
  } catch (error) {
    // Where Claude Code has given up on the call there is no fault.
    if (!call.signal.aborted) await tellFault($, call, error, call, operation, false)
    return null
  }
}
