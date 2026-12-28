// Says when the work at hand is likely to end and what it takes of the week, from measured figures alone.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/records.ts'
import type { Call, Operation, Outcome, Unreadable } from '../core/types.ts'
import { type AtHand, readAtHand } from '../io/at-hand.ts'
import { orFault } from '../io/fault.ts'
import { look } from '../io/holder.ts'
import { goesOnByItself, readStand } from '../io/week-held.ts'
import { offer } from '../io/week-message.ts'
import { nameFile, ran } from '../io/work.ts'
import { type WorkFiles, workFiles } from '../io/work-files.ts'
import { estimateTexts, type Hold } from '../text/estimate.ts'
import { statusTexts } from '../text/status.ts'
import { sayStand } from './end-check.ts'
import { type CheckStand, findCheckStand, isCheckOut, sayEnd, sayWeek } from './likely-end.ts'
import { type Progress, progressOf } from './progress.ts'
import { placeOf } from './sections.ts'

export function estimate($: EngineInterface): Operation {
  return {
    name: 'estimate',
    summary: 'Says how far the work is, when it is likely to end and what it takes of the week',
    input: { type: 'object', properties: {}, additionalProperties: false },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: (call) => runEstimate($, call),
  }
}

/** It reads the work that stands in the folder, whichever conversation holds it, since it changes nothing. */
async function runEstimate($: EngineInterface, call: Call): Promise<Outcome> {
  const failed = (text: string): Outcome => ({ kind: 'failed', text })
  const found = await readAtHand($, call, 'anyones')
  if (found.kind === 'unreadable') return failed(nameFile(found.file))
  if (found.kind !== 'found') return failed(statusTexts.noWork)
  const { folder, work, session } = found
  if (work.end !== null) return failed(statusTexts.workEnded(work.name, work.end.at))
  const files = workFiles($, folder)
  const shut = await unreadableIn(files)
  if (shut.length > 0) return failed(shut.map(nameFile).join('\n'))
  const isHere = await isAtHand($, call)
  const isPerson = call.caller === 'person'
  const beside = isPerson && !isHere ? estimateTexts.notFromHere : null
  if (session === null) return ran([estimateTexts.noSession, isPerson ? null : estimateTexts.noOwnTime, beside])
  const progress = progressOf($, call.place.workspace, { folder, session }, files)
  const [stand, end, week] = await Promise.all([
    sayStand($, progress),
    endOrHold($, call, { work, progress }, isHere),
    sayWeek($, call.place.roots, work, (await files.log()).items, session),
  ])
  return ran([stand, end, week, beside])
}

/** What an estimate rests on and cannot be read, since a figure from half of the records would be a wrong one. */
async function unreadableIn({ agents, log, ledger }: WorkFiles): Promise<readonly Unreadable[]> {
  return (await Promise.all([agents(), log(), ledger()])).flatMap(({ unreadable }) => unreadable)
}

async function isAtHand($: EngineInterface, call: Call): Promise<boolean> {
  return (await look($, call)).kind === 'holds'
}

/** The end, or what holds it back: whoever checks the work is an agent too, until they are out. */
async function endOrHold($: EngineInterface, call: Call, { work, progress }: AtWork, isHere: boolean): Promise<string> {
  const { session } = progress
  const check = await findCheckStand($, progress, work)
  const hold = session.stoppedAt === null ? await findHold($, call, { progress, check, isHere }) : { kind: 'stopped' as const }
  if (hold !== null) return hold.kind === 'week' ? offer($, call, estimateTexts.noEndNow(hold)) : estimateTexts.noEndNow(hold)
  // Behind the command that a person types where the work goes on, Claude has the next turn.
  const byPerson = isHere ? 'claudeNext' : 'askThere'
  return sayEnd($, call.place.roots, session, check, call.caller === 'person' ? byPerson : 'claude')
}

/** A work with the progress of its open session. */
export interface AtWork {
  readonly work: Work
  readonly progress: Progress
}

/** The work in this folder, whichever conversation holds it, as it stands now, or `null` where it has no open session. */
export async function findAtWork($: EngineInterface, call: Call): Promise<AtWork | null> {
  return atWorkIn($, call, await readAtHand($, call, 'anyones'))
}

/** The same for whoever has read it already. `files` are handed over where they are read for the same answer. */
export function atWorkIn($: EngineInterface, { place }: Call, found: AtHand, files?: WorkFiles): AtWork | null {
  if (found.kind !== 'found' || found.session === null) return null
  return { work: found.work, progress: progressOf($, place.workspace, { folder: found.folder, session: found.session }, files) }
}

interface Held {
  readonly progress: Progress
  readonly check: CheckStand
  readonly isHere: boolean
}

/** What of the week holds back whoever is still to check the work, or `null` where nothing does. */
async function findHold($: EngineInterface, call: Call, { progress: { files, session }, check, isHere }: Held): Promise<Hold | null> {
  const week = isCheckOut((await files.ledger()).items, session, check) ? null : await readStand($, call)
  if (week?.isHeld !== true) return null
  if (week.share < week.stop) return { kind: 'anew' }
  return isHere ? { kind: 'week', resetsAt: week.resetsAt, goesOn: await goesOnByItself($, week) } : { kind: 'elsewhere' }
}

/**
 * The end in one sentence, as `status` names it, or `null` where there is none to name: before the check of a small work, while
 * a stop holds the work, which `status` says itself, and where a record cannot be read.
 */
async function endInOneLine($: EngineInterface, call: Call, atWork: AtWork | null): Promise<string | null> {
  if (atWork === null) return null
  const { work, progress } = atWork
  const { session, files } = progress
  if (session.stoppedAt !== null || (await unreadableIn(files)).length > 0) return null
  const check = await findCheckStand($, progress, work)
  if (check.sentAt === null && !check.isLarge) return null
  const isHere = await isAtHand($, call)
  if ((await findHold($, call, { progress, check, isHere })) !== null) return null
  return sayEnd($, call.place.roots, session, check, call.caller !== 'person' ? 'claude' : isHere ? 'askHere' : 'askThere')
}

/** The same beside what an operation answers, which a fault in it costs nothing else. */
export function endBeside($: EngineInterface, call: Call, operation: string, atWork: Promise<AtWork | null>): Promise<string | null> {
  return orFault($, { ...placeOf(call, operation), scope: call, signal: call.signal }, null, async () => endInOneLine($, call, await atWork))
}
