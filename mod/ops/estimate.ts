// Says when the session is likely to end and what it takes of the week, from measured figures alone.
import type { EngineInterface } from 'claude-code'
import { standingSessions } from '../core/forecast.ts'
import { findOpenSession } from '../core/holder.ts'
import { endIn, type Likely } from '../core/likely.ts'
import { modelOf } from '../core/model.ts'
import type { Session } from '../core/records.ts'
import type { Call, Operation, Outcome, Scope } from '../core/types.ts'
import { goesOnByItself } from '../events/week-stop.ts'
import { readSettings } from '../io/config.ts'
import { keepSaid, noteTold, type Outlook, readOutlook, readOwn, readRate } from '../io/likely.ts'
import { readTier } from '../io/plan-tier.ts'
import { readUsage } from '../io/usage.ts'
import { readStand } from '../io/week-held.ts'
import { nameFile, ran, refuse } from '../io/work.ts'
import { estimateTexts, type Expected, type Hold, type Paid, shareOfAccount } from '../text/estimate.ts'
import { statusTexts } from '../text/status.ts'
import { noteByHand } from '../text/work.ts'
import { sayStand } from './end-simple.ts'
import { type CheckStand, findCheckStand, goesByPast, holdsFolder, isCheckOut, readRecords, type Records, sayEnd, sayWeek } from './estimate-simple.ts'
import { isByScript } from './open.ts'
import { tellFault } from './sections.ts'

export function estimate($: EngineInterface): Operation {
  return {
    name: 'estimate',
    summary: 'Says when the session is likely to end and what it takes of the week',
    input: {
      type: 'object',
      properties: {
        agents: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              session: { type: 'string', minLength: 1, description: 'The name of a session of the plan.' },
              count: { type: 'integer', minimum: 0, description: 'How many agents you expect in it.' },
            },
            required: ['session', 'count'],
            additionalProperties: false,
          },
          description:
            'For the approval of a plan and for a specification: how many agents you expect in each session. ' +
            'The answer then gives their share of the week in place of the forecast for the session at hand.',
        },
      },
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: (call) => runEstimate($, call),
    byHand: ['Say that there is no computed forecast, and give no figure from memory.', noteByHand],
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

  // The dispatch has held the field to its schema.
  const expected = call.input.agents as unknown as readonly Expected[] | undefined
  if (expected !== undefined) {
    const known = standingSessions(records.plan).map(({ name }) => name)
    const strange = expected.map(({ session }) => session).filter((name) => !known.includes(name))
    if (strange.length > 0) return refuse(estimateTexts.unknownSession(strange, known))
    return ran([estimateTexts.expected(expected, await readPaid($, call, records))])
  }

  const isHere = await holdsFolder($, call)
  const isPerson = call.caller === 'person'
  const besides = isPerson && !isHere ? [estimateTexts.notFromHere] : []
  const noTimeSaid = isPerson ? [] : [estimateTexts.noOwnTime]
  const session = findOpenSession(records.work)
  if (session === null) return ran([estimateTexts.noSession, ...noTimeSaid, ...besides])
  if (goesByPast(records)) {
    const { roots } = call.place
    const [stand, end, week] = await Promise.all([sayStand($, call.place, records.work), endOfSimple($, call, records, session, isHere), sayWeek($, roots, records, session)])
    return ran([stand, end, week, ...besides])
  }
  const outlook = await readOutlook($, call, records, session)
  if (outlook === null) return ran([estimateTexts.noItem, ...noTimeSaid, ...besides])
  const isNoted = isHere && !isPerson
  if (isNoted) await noteTold($, call, records, outlook)
  // The person who typed it here has read the end too, so the next line speaks of this one.
  if (isHere) await keepSaid($, call, records, outlook)
  const hold = await findHold($, call, outlook, isHere)
  return ran([...describe(outlook, await readPaid($, call, records), { isAsked: isNoted, hold }), ...besides])
}

/** The end of a work without a plan, or what holds it back: whoever checks it is an agent too, until they are out. */
async function endOfSimple($: EngineInterface, call: Call, records: Records, session: Session, isHere: boolean): Promise<string> {
  const isStopped = session.stoppedAt !== null
  const check = await findCheckStand($, call.place, records, session)
  const isHeld = isStopped || (await isWeekHeld($, call, records, session, check))
  const hold = await findHold($, call, { isStopped, isHeld }, isHere)
  if (hold !== null) return estimateTexts.noEndNow(hold)
  // Behind the command that a person types where the work goes on, Claude has the next turn.
  const byPerson = isHere ? 'claudeNext' : 'askThere'
  return sayEnd($, call.place.roots, session, check, call.caller === 'person' ? byPerson : 'claude')
}

async function isWeekHeld($: EngineInterface, scope: Scope, records: Records, session: Session, check: CheckStand): Promise<boolean> {
  return !isCheckOut(records, session, check) && (await readStand($, scope))?.isHeld === true
}

/** What holds new agents back, or `null` where nothing does. */
async function findHold($: EngineInterface, scope: Scope, { isStopped, isHeld }: Pick<Outlook, 'isStopped' | 'isHeld'>, isHere: boolean): Promise<Hold | null> {
  if (!isHeld) return null
  const week = isStopped ? null : await readStand($, scope)
  if (week === null) return { kind: 'stopped' }
  if (week.share < week.stop) return { kind: 'anew' }
  return isHere ? { kind: 'week', resetsAt: week.resetsAt, goesOn: await goesOnByItself($, week) } : { kind: 'elsewhere' }
}

async function readPaid($: EngineInterface, scope: Scope, records: Records): Promise<Paid> {
  const week = await readUsage($)
  if (week.kind !== 'noWeeklyWindow') {
    const rate = await readRate($, scope, records)
    return { kind: 'share', ...(rate ?? { points: null, tier: await readTier($) }) }
  }
  return { kind: 'use', model: modelOf((await readSettings($, scope)).layers).model }
}

/** What stands in for the week where nobody has measured what the agents to come take of it. */
const unknownWeek = ({ forecast, isHeld }: Outlook, paid: Paid): readonly string[] =>
  isHeld || paid.kind === 'use' || paid.points !== null || forecast.toCome.length === 0 ? [] : [estimateTexts.weekUnmeasured(forecast.toCome.length, paid)]

/** The answer, a paragraph each. `isAsked` is whether it goes to the coordinator that works here. */
function describe(
  outlook: Outlook,
  paid: Paid,
  { isAsked, hold }: { readonly isAsked: boolean; readonly hold: Hold | null },
): readonly (string | null)[] {
  const { forecast, likely } = outlook
  const { toCome, isDone, isRepairLeft, guessed } = forecast
  if (hold !== null && toCome.length === 0) return [estimateTexts.held(null, hold)]
  if (isDone) return [estimateTexts.nothingLeft]
  if (likely === null) {
    // Where nothing at all was measured, no count stands beside the sentence, or it would read as one.
    const isMeasured = paid.kind === 'share' && paid.points !== null
    return [
      hold === null ? null : estimateTexts.noEndNow(hold),
      noTime(outlook),
      isAsked && standInOf(outlook) === null ? estimateTexts.noOwnTime : null,
      isMeasured && toCome.length > 0 ? estimateTexts.toCome(toCome, paid) : null,
      ...unknownWeek(outlook, paid),
    ]
  }
  const count =
    toCome.length === 0
      ? [isRepairLeft ? estimateTexts.repairLeft : estimateTexts.lastOnes, ...estimateTexts.guessed(guessed)].join(' ')
      : estimateTexts.toCome(toCome, paid, guessed)
  if (hold !== null) return [estimateTexts.held(likely.minutes, hold), count]
  return [...tell(outlook, likely, isAsked, paid.kind === 'share' ? paid.points : null), ...(isAsked ? toAsk(outlook) : []), count, ...unknownWeek(outlook, paid)]
}

/**
 * What stands in for the time of a plan of one part until it was built and read: the shortest and the longest of three
 * trials of 26 December 2026 with such a plan, from the start to the end of the work. Two of them were on one wish.
 */
const trials = { from: 23, to: 33 } as const

/**
 * What these trials say of a work of which no time is known, or `null` where it is not like theirs. An earlier work whose
 * builds the coordinator made itself measured none, so the trials stand in behind that one too.
 */
function standInOf({ parts, forecast, session, isHeld, now }: Outlook): string | null {
  // In a review nothing is built, and at the level `quick` nobody reads, so neither brings repairs.
  if (parts.all !== 1 || !forecast.canBringRepairs) return null
  return estimateTexts.standIn(trials, isHeld || session.conversations.length > 1 ? null : Date.parse(session.start), now)
}

/** Why no time can be told, behind the one told before where there was one. */
function noTime(outlook: Outlook): string {
  const before = movedBy(outlook)
  const { hasFigures, forecast, parts } = outlook
  const standIn = standInOf(outlook)
  return `${before}${hasFigures && standIn === null ? estimateTexts.notMeasured(forecast.unmeasured, before !== '') : estimateTexts.firstFigure(parts, forecast.canBringRepairs, before !== '', standIn)}`
}

/** What the person is told: when it is done and how that differs from what they heard before, behind what the week does not hold. */
function tell(outlook: Outlook, likely: Likely, isAsked: boolean, points: number | null): readonly string[] {
  const { parts, now, end: moment, tooMuch, pause, forecast } = outlook
  const isFull = tooMuch !== null && !(isAsked && tooMuch.wasTold)
  // What is said of the week names the moment already.
  const end = estimateTexts.ends(likely, {
    ...{ parts, points: isFull ? null : points, now, end: moment, pause },
    ...{ isGuessed: forecast.guessed.length > 0, isPauseNamed: !isFull },
  })
  return [...(isFull ? [estimateTexts.weekFull({ ...tooMuch, ...pause }, likely.agents)] : []), `${movedBy(outlook)}${end}`]
}

/** What stands in front of an end that differs from the one told before. */
function movedBy({ said, move, parts, likely, now }: Outlook): string {
  if (said === null || said.isLeast) return ''
  // Where it is due any moment, the sentence itself says that it takes longer.
  if (move === 'later' && likely !== null && endIn(likely) < 1) return ''
  return estimateTexts.moved(move, said, now, parts.all > said.parts)
}

/**
 * The end in one sentence, as `status` names it, or `null` where there is none to name: with no part planned, while a stop
 * holds the work, which `status` says itself, and where a record cannot be read. Where this conversation works in the
 * folder and the person hears it, it is kept as one that was told. No notice tells it again then, so where Claude looked
 * and it is news, the answer says to pass it on. What Claude alone read was told to nobody.
 */
export async function endInOneLine($: EngineInterface, call: Call): Promise<string | null> {
  const read = await readRecords($, call)
  const session = read.kind === 'read' ? findOpenSession(read.records.work) : null
  if (read.kind !== 'read' || session === null) return null
  if (goesByPast(read.records)) {
    const check = await findCheckStand($, call.place, read.records, session)
    // Before the check of a small one there is no moment to name, and the person's stop and the week's are said beside it.
    const isNone = (check.sentAt === null && !check.isLarge) || session.stoppedAt !== null || (await isWeekHeld($, call, read.records, session, check))
    if (isNone) return null
    const byPerson = (await holdsFolder($, call)) ? 'askHere' : 'askThere'
    return sayEnd($, call.place.roots, session, check, call.caller === 'person' ? byPerson : 'claude')
  }
  const outlook = await readOutlook($, call, read.records, session)
  if (outlook === null || outlook.isHeld) return null
  const { likely, end, forecast, parts, hasFigures, now, move, pause } = outlook
  const isHere = await holdsFolder($, call)
  if (forecast.isDone) {
    if (isHere && call.caller === 'person') await keepSaid($, call, read.records, outlook)
    return estimateTexts.nothingLeft
  }
  const isNamed = likely !== null && likely.minutes.likely !== null && end !== null
  // The least it can take is not named here, so it is not kept as told either.
  const isNews = isHere && call.caller === 'coordinator' && !(await isByScript($)) && (isNamed ? move !== 'same' || pause.move !== null : move === 'gone')
  if (isNews || (isHere && call.caller === 'person')) await keepSaid($, call, read.records, isNamed ? outlook : { ...outlook, likely: null }, false)
  const pass = (said: string): string => (isNews ? estimateTexts.nameEnd(said) : said)
  const waitsFor = likely !== null ? 'likely' : hasFigures ? null : 'first'
  if (!isNamed) return pass(`${movedBy(outlook)}${standInOf(outlook) ?? estimateTexts.noEndYet(parts, waitsFor)}`)
  const told = { minutes: likely.minutes.likely, end, now, pause, isGuessed: forecast.guessed.length > 0, waiting: parts.waiting }
  return pass(`${movedBy(outlook)}${estimateTexts.end(likely.basis, told)}`)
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

/** What the coordinator does about it, once. `isAtOrder` is whether an order stands above that has to wait for the answer. */
const toAsk = ({ tooMuch }: Outlook, isAtOrder = false): readonly string[] =>
  tooMuch?.canAsk !== true || tooMuch.wasTold ? [] : [estimateTexts.askFirst, ...(isAtOrder ? [estimateTexts.holdOrder] : [])]

/** Whether nobody was told yet that the week does not hold the parts still to begin, which changes what goes out next. */
const isFullNews = ({ tooMuch }: Outlook): boolean => tooMuch?.canAsk === true && !tooMuch.wasTold

/**
 * What the end of an agent adds for the coordinator, which so asks for no estimate of its own: the end where none was told
 * yet or where it has moved, and once that the one told no longer holds, that the work does not fit into the week or will
 * probably fit after all, or that nobody is planned any more. Where the end told stands it says that one, for the line that closes the coordinator's reply, since the
 * conversation may have been compacted or cleared behind it, and while the week holds new agents that none does. `null` where
 * no end was told, and where a script typed the start, so that nobody reads a reply before the last, unless the work does not
 * fit into the week. What a call of `estimate` notes in the log is noted here too.
 */
export async function estimateAtEnd($: EngineInterface, scope: Scope): Promise<string | null> {
  const own = await readOwn($, scope)
  if (own === null) return null
  const { records, outlook } = own
  const { likely, end, isHeld, isStopped, tooMuch, said, move, pause, forecast, now } = outlook
  const isTold = likely !== null && (move !== 'same' || pause.move === 'goes' || (tooMuch !== null && !tooMuch.wasTold))
  await noteTold($, scope, records, outlook)
  if ((await isByScript($)) && !(isTold && isFullNews(outlook))) return null
  if (isHeld) return said !== null && !isStopped ? estimateTexts.nameNone : null
  if (forecast.isDone) {
    // Each repair that ends leaves nobody planned again, which is no news.
    if (outlook.isLeftHeard) return null
    await keepSaid($, scope, records, outlook)
    return estimateTexts.nameEnd(estimateTexts.nothingLeft)
  }
  if (likely === null && move === 'gone') {
    await keepSaid($, scope, records, outlook)
    return estimateTexts.nameEnd(noTime(outlook))
  }
  // Where the line is left out, the end last told stays the one a later move is measured by.
  if (!isTold) return said?.isLeast === false && end !== null && likely !== null ? estimateTexts.stands(endIn(likely), end, now, pause) : null
  return nameNew($, scope, records, outlook, likely)
}

/**
 * What the answer of `brief` adds for the coordinator, who reads it just before the agent goes out: the end, where none that
 * was told in this session lies ahead or where the person has not heard what the session takes of the week, and that the week
 * does not hold the work, with the question of what comes first, where nobody was told that. So the person knows all of it
 * before the first agent is at work, where an earlier session or work of the project measured something. `null` where none
 * is so, and nothing is noted then, since a count without minutes would leave the next session no factor.
 */
export async function estimateAtOrder($: EngineInterface, scope: Scope): Promise<string | null> {
  const own = await readOwn($, scope)
  if (own === null) return null
  const { records, outlook } = own
  const { likely, end, isHeld, isWeekHeard, tooMuch, said, move, now } = outlook
  const liesAhead = said !== null && !said.isLeast && Date.parse(said.end) >= now
  const isNew = (end !== null && (!isWeekHeard || (!liesAhead && move !== 'same'))) || (tooMuch !== null && !tooMuch.wasTold)
  if (likely === null || isHeld || !isNew) return null
  await noteTold($, scope, records, outlook)
  if ((await isByScript($)) && !isFullNews(outlook)) return null
  return nameNew($, scope, records, outlook, likely, true)
}

/** Hands the coordinator what is new of the end for the person, and keeps it as told. Behind a start by a script nobody is told it. */
async function nameNew($: EngineInterface, scope: Scope, records: Records, outlook: Outlook, likely: Likely, isAtOrder = false): Promise<string> {
  const { forecast, move, isWeekHeard } = outlook
  const isHeard = !(await isByScript($))
  if (isHeard) await keepSaid($, scope, records, outlook)
  const paid = await readPaid($, scope, records)
  const points = paid.kind === 'share' ? paid.points : null
  const source = points !== null && forecast.toCome.length > 0 ? [shareOfAccount] : move === 'first' || !isWeekHeard ? unknownWeek(outlook, paid) : []
  const told = [...tell(outlook, likely, true, points), ...estimateTexts.guessed(forecast.guessed), ...source].join(' ')
  return [isHeard ? estimateTexts.nameEnd(told) : told, ...toAsk(outlook, isAtOrder)].join(' ')
}
