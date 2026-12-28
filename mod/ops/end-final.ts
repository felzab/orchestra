// The final reading of a work, and what the person reads of the whole of it.
import type { EngineInterface } from 'claude-code'
import { findStage, isAccepted, type Ordered } from '../core/covered.ts'
import { goesIntoGit } from '../core/declared.ts'
import { hasClock, saidIn } from '../core/likely.ts'
import { asOneLine } from '../core/one-line.ts'
import { agentsFolder, requestFile, workFile } from '../core/paths.ts'
import { partsOf } from '../core/readers.ts'
import { hasNothingLeft, isOfSession } from '../core/ready.ts'
import { type Amendment, asHelper, asWork, type Helper, isOfKind, type LogLine, type Plan, type PlannedItem } from '../core/records.ts'
import { stepOfPerson, type TableRow } from '../core/requirement-table.ts'
import { readSource } from '../core/sources.ts'
import { timeAt } from '../core/time.ts'
import type { EndFacts, EndPart } from '../core/types.ts'
import { builtIn, whyNoFinal } from '../io/last-reading.ts'
import { readOpen } from '../io/ledger.ts'
import { FileShut, filesAt, handedOver, readStand, type Stand } from '../io/readings.ts'
import { readEntries, readJson, readText } from '../io/store.ts'
import { readUsage } from '../io/usage.ts'
import { nameFile } from '../io/work.ts'
import { coveredTexts } from '../text/covered.ts'
import { askAboutFinal, finalTexts as texts } from '../text/final.ts'
import { isByScript } from './open.ts'
import { judgePlan } from './plan-show.ts'
import { holdsAll } from './review-final.ts'

export function finalParts($: EngineInterface): readonly EndPart[] {
  return [{ kind: 'bar', name: askAboutFinal, ask: (facts) => askFinal($, facts) }]
}

/** Behind a recorded end nobody can read any more, so then it keeps nothing open. */
async function askFinal($: EngineInterface, { call, folder, session, next }: EndFacts): Promise<string | null> {
  if (session.end !== null || next !== null) return null
  try {
    const stand = await readStand($, folder)
    if ((await whyNoFinal($, call, stand)) !== null) return null
    const ordered: Ordered[] = []
    for (const one of stand.ordered) {
      const isOwn = one.stage.stage === 'final' && stand.session.stages?.includes(one.stage) === true
      if (isOwn && (await holdsAll($, call, stand, one.stage.commit))) ordered.push(one)
    }
    const found = findStage('final', [], { readings: stand.readings, ordered })
    if ('read' in found) return null
    return coveredTexts.stays(session.name, [found.gap.kind === 'waits' ? coveredTexts.gap(found.gap, { by: '' }) : texts.unread, ...sayEnough(stand)])
  } catch (error) {
    if (error instanceof FileShut) return coveredTexts.stays(session.name, [nameFile(error.file)])
    throw error
  }
}

/**
 * How a person who has said that it is enough is done, for a refusal that names readings and small things alone, or nothing
 * where a part is still to be built, here or in a session to come.
 */
export function sayEnough({ work, session, plan }: Pick<Stand, 'work' | 'session' | 'plan'>): readonly string[] {
  const begun = work.sessions.map(({ name }) => name)
  const isAhead = plan.sessions.some(({ name, state }) => state === 'planned' && !begun.includes(name))
  const isUnbuilt = (one: PlannedItem): boolean =>
    one.landed === undefined && goesIntoGit(one) && isOfSession(plan, one, session.name) && !hasNothingLeft(one, plan, begun)
  // Where the session has no branch nothing lands, and the look at the plan came before this one.
  const isLeft = work.kind === 'build' && session.branch !== null && partsOf(plan, work.kind).some(isUnbuilt)
  return isAhead || isLeft ? [] : [coveredTexts.enough]
}

const part = (heading: string, lines: readonly string[]): string => [`## ${heading}`, '', ...lines].join('\n')

/**
 * What was made for a requirement, by the records alone, and when it was made last, 0 where nobody can say. `null` where
 * nothing was: work that has to land and did not is in no file of the person's.
 */
export async function findMade(
  $: EngineInterface,
  { call: { place }, folder, work, plan, lines }: EndFacts,
  helpers: readonly Helper[],
  row: TableRow,
): Promise<{ readonly how: 'built' | 'studied'; readonly at: number } | null> {
  const item = plan?.items?.find(({ id }) => id === row.item)
  if (item === undefined) return null
  const { landed, paths } = item
  const timeOf = (line: LogLine | undefined): number => Date.parse(line?.at ?? '') || 0
  if (landed !== undefined) return { how: 'built', at: timeOf(lines.findLast((line) => isOfKind(line, 'landed') && line.commit === landed)) }
  const owner = work.sessions.find(({ name }) => name === row.session)
  // One that was put off to a session that never came has no owner by now whose branch would say it.
  const isInGit = (owner === undefined ? work.sessions : [owner]).some(({ branch }) => branch !== null)
  if (goesIntoGit(item) && isInGit) return null

  const own = helpers.filter((one) => one.item === item.id)
  const taken = own.flatMap(({ name, type, rounds = 1 }) =>
    isAccepted(name, rounds, lines)
      ? [{ isWriter: type === 'orchestra:writer', at: timeOf(lines.findLast((line) => isOfKind(line, 'judged') && line.agent === name)) }]
      : [],
  )
  const written = taken.filter(({ isWriter }) => isWriter).map(({ at }) => at)
  if (paths.length > 0 && !own.some(({ type }) => type === 'orchestra:writer')) {
    // Claude's own stands where the plan says, and nobody reports on it.
    const since = Date.parse(work.createdAt)
    const files = (await Promise.all(paths.map((path) => filesAt($, place.workspace, path, since)))).flat()
    const isOld = files.some(({ at }) => at !== null && at < since)
    // One with an older date can have been copied in or have stood there before, and only what a reader was given is known.
    const isGiven = isOld ? await whatWasRead($, folder, row.session) : () => false
    written.push(...files.flatMap(({ path, at }) => (at === null || (at < since && !isGiven(path)) ? [] : [Math.max(at, since)])))
  }
  if (written.length > 0) return { how: 'built', at: Math.max(...written) }
  return paths.length === 0 && taken.length > 0 ? { how: 'studied', at: 0 } : null
}

/**
 * As `handedOver` tells it, by the readings since the session that was to make it began: one before that was given what stood
 * there already. Behind a file that cannot be read, which another part of the handback names, nobody was given anything.
 */
async function whatWasRead($: EngineInterface, folder: string, owner: string | null): Promise<(path: string) => boolean> {
  try {
    const stand = await readStand($, folder)
    const { sessions } = stand.work
    const from = sessions.findIndex(({ name }) => name === owner)
    const since = from === -1 ? [] : sessions.slice(from).flatMap(({ stages = [] }) => stages)
    return handedOver(owner === null ? stand : { ...stand, ordered: stand.ordered.filter(({ stage }) => since.includes(stage)) })
  } catch (error) {
    if (error instanceof FileShut) return () => false
    throw error
  }
}

/** The sentences of the request that ask for something, by their numbers. */
const wishesIn = (request: string, plan: Plan | null): readonly { readonly number: number; readonly sentence: string }[] =>
  [...request.matchAll(/^(\d+)\. (.*)$/gm)]
    .map(([, digits, sentence = '']) => ({ number: Number(digits), sentence: sentence.trim() }))
    .filter(({ number }) => plan?.context?.includes(number) !== true)

/**
 * How many read all of the work once more at the end of this session, or 0, also where a file of it cannot be read. One who
 * read only what another of them had left is none of these.
 */
export async function countLastReaders($: EngineInterface, { folder, session }: EndFacts): Promise<number> {
  if (session.stages?.some(({ stage }) => stage === 'final') !== true) return 0
  try {
    const { readings, ordered, session: read } = await readStand($, folder)
    const isOwn = ({ stage }: Ordered): boolean => stage.stage === 'final' && read.stages?.includes(stage) === true
    const found = findStage('final', [], { readings, ordered: ordered.filter(isOwn) })
    if (!('read' in found)) return 0
    const { readers, further = [] } = found.read
    return readers.length - further.length
  } catch (error) {
    if (error instanceof FileShut) return 0
    throw error
  }
}

/** A sentence of theirs with what became of it, each ending once, and the statements it holds for where there are several. */
interface Wish {
  readonly sentence: string
  readonly endings: readonly { readonly ending: string; readonly statements: readonly string[] }[]
}

/** The part of the handback on everything the person asked for, or `null` where the work goes on. */
export async function describeWishes($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const wishes = await findWishes($, facts)
  if (wishes === null) return null
  if (typeof wishes === 'string') return part(texts.wishes, [wishes])
  // A sentence that asks for nothing has no line, and a gap in the numbers would read as a wish that was lost.
  const lines = wishes.map(({ sentence, endings }, index) => texts.wish(index + 1, sentence, endings.map(({ ending, statements }) => texts.ending(ending, statements))))
  return part(texts.wishes, lines)
}

/** The person ended the work here, in this call or in the one whose handback is given again. */
export const isStopped = ({ endsWork, work }: EndFacts): boolean => endsWork !== null || work.end?.how === 'stopped'

/**
 * What became of each thing they asked for, or why nobody can say, or `null` where the work goes on or was made in one session
 * and came to its own end, which it does with nothing left out.
 */
export async function findWishes($: EngineInterface, facts: EndFacts): Promise<readonly Wish[] | string | null> {
  const { call, folder, work, plan, next } = facts
  if (next !== null || plan === null || builtIn(work).length < (isStopped(facts) ? 1 : 2)) return null
  const request = await readText($, requestFile(folder))
  if (request.kind === 'unreadable') return nameFile(request.file)
  if (request.kind === 'missing') return null
  const { rows, rulings, amendments } = await judgePlan($, folder, work, plan)

  const byRuling = (number: number | null | undefined): string | null => {
    const at = rulings.items.find((one) => one.number === number)?.at
    return at === undefined ? null : texts.leftOut(at)
  }
  const { items: helpers } = await readEntries($, agentsFolder(folder), asHelper)
  // One that was put to the person is a question from then on. A step says who has it in hand, and not that it is not met.
  const { items: open } = await readOpen($, call, work.name)
  const unmet = open.flatMap(({ kind, requirement }) => (kind === 'step' ? [] : (requirement ?? [])))
  /** When its statement changed last, or 0. */
  const changedAt = (id: string): number => {
    const isIt = ({ requirement, planned, built }: Amendment['changes'][number]): boolean =>
      requirement === id && planned !== null && built !== null && planned.statement !== built.statement
    return Date.parse(amendments.items.findLast(({ changes }) => changes.some(isIt))?.at ?? '') || 0
  }
  /** The first of these that holds: the person or the plan took it out, it is not met, it was shown, something was made, somebody else has it. */
  const endingOf = async (row: TableRow): Promise<string> => {
    const { id, carried, dropped, notBuilt } = row.requirement
    const amendment = amendments.items.find((one) => one.id === notBuilt)
    const takenOut = byRuling(dropped?.ruling ?? amendment?.ruling) ?? (amendment === undefined ? null : texts.leftOutFor(asOneLine(amendment.reason)))
    if (takenOut !== null) return takenOut
    // Its proof held once, and the last run of it says that it holds no more.
    if (unmet.includes(id)) return texts.unmet
    if (row.state === 'proven') return stepOfPerson(id, open) === undefined ? texts.settled : texts.forLook
    const made = await findMade($, facts, helpers.map(({ value }) => value), row)
    if (made?.how === 'studied') return texts.studied
    if (made !== null) return made.at < changedAt(id) ? texts.changedSince : texts.unshown
    // No further session comes, so whoever put it off to one did not leave it out.
    if (carried === undefined || row.isToSession) return texts.unbuilt
    return byRuling(carried.ruling) ?? texts.passedOn(carried.holder)
  }
  const ends = new Map(await Promise.all(rows.map(async (row) => [row, await endingOf(row)] as const)))
  const wishes = wishesIn(request.value, plan).map((sentence): Wish => {
    const own = [...ends].filter(([{ requirement }]) => readSource(requirement.source)?.sentences.includes(sentence.number) === true)
    const endings = [...new Set(own.map(([, ending]) => ending))].map((ending, _at, all) => ({
      ending,
      statements: all.length === 1 ? [] : own.filter(([, one]) => one === ending).map(([{ requirement }]) => asOneLine(requirement.statement)),
    }))
    return { sentence: sentence.sentence, endings: endings.length === 0 ? [{ ending: texts.unbuilt, statements: [] }] : endings }
  })
  return wishes.length === 0 ? null : wishes
}

/** The part of the handback with the figures of the work, or `null`. It is not asked for where one paragraph said it all. */
export async function describeFigures($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const { call, folder, session, lines } = facts
  // Where a script started the work nobody read a reply before this one, so nobody was told a time.
  const told = (await isByScript($)) ? undefined : saidIn(lines, session.name).find(hasClock)
  // The facts stand as before this call, which has recorded the end by now.
  const work = session.end === null ? await readJson($, workFile(folder), asWork) : null
  const recorded = work?.kind === 'found' ? work.value.sessions.find(({ name }) => name === session.name)?.end : session.end
  const ended = recorded ?? timeAt(await $.clock.now())
  const usage = lines.filter((line) => line.kind === 'usage' && line.session === session.name)
  // At a later call the week has gone on without the session.
  const now = session.end === null ? await readUsage($) : null
  const share = shareOf(usage, now?.kind === 'read' ? now : undefined)
  call.signal.throwIfAborted()
  // Whoever was told no time expects none to be compared.
  return part(texts.figures, [[texts.share(share), ...(told === undefined ? [] : [texts.end(told.end, ended, told.as.includes('paused'))])].join(' ')])
}

/** The points of the week between the session's start and its end, which is noted only behind this part and is `now` till then. */
function shareOf(usage: EndFacts['lines'], now: { readonly percent: number; readonly resetsAt: string | null } | undefined): number | null {
  const [start, noted] = ['start', 'end'].map((when) => usage.find((line) => line.when === when))
  const end = noted ?? now
  if (typeof start?.percent !== 'number' || typeof end?.percent !== 'number') return null
  const isOneWeek = typeof start.resetsAt === 'string' && start.resetsAt === end.resetsAt && end.percent >= start.percent
  return isOneWeek ? Math.round(end.percent - start.percent) : null
}
