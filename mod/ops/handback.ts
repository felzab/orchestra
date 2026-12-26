// The parts of the handback, the reply that closes a session: five that stand together, what follows them where it has
// something to name, and last how the next session begins. After a small work one paragraph stands in the place of the five.
import type { EngineInterface } from 'claude-code'
import { nobody, sortEntries } from '../core/covered.ts'
import { isPlanning } from '../core/names.ts'
import { standingNotes } from '../core/noted.ts'
import { isPlanPoint } from '../core/plan-reading.ts'
import { agentsFolder, amendmentsFile, handbackFile, ledgerFolder, reportFile, reportPage } from '../core/paths.ts'
import {
  type Amendment,
  asAmendment,
  asHelper,
  asLedgerLine,
  asReport,
  type Helper,
  isOfKind,
  type LedgerEntry,
  type LedgerLine,
  openEntries,
  type Plan,
  type PlannedItem,
  type Session,
} from '../core/records.ts'
import { isStage } from '../core/readers.ts'
import { stepOfPerson, type TableRow } from '../core/requirement-table.ts'
import { isSavingsProposal } from '../core/savings.ts'
import { readSource } from '../core/sources.ts'
import type { Call, EndFacts, EndPart, Gathered } from '../core/types.ts'
import { readOpen } from '../io/ledger.ts'
import { FileShut, readStand } from '../io/readings.ts'
import { readEntries, readJson, readLines, writeText } from '../io/store.ts'
import { unlandedWork } from '../io/unlanded.ts'
import { leftName } from '../io/waiting.ts'
import { endUnwritten, nameFile } from '../io/work.ts'
import { findAllWorks } from '../io/works.ts'
import { listBranches } from '../io/workspace.ts'
import { namedAtMost } from '../text/end-waiting.ts'
import { handbackSteps, handbackTexts, listEntries } from '../text/handback.ts'
import { plainText } from '../text/status.ts'
import { agentKinds } from './agents-section.ts'
import { countLastReaders, describeFigures, describeWishes, findMade } from './end-final.ts'
import { describeUnread } from './end-review.ts'
import { findUnread, outlives } from './end-waiting.ts'
import { untriedIn } from './judge.ts'
import { isByScript } from './open.ts'
import { readTable } from './plan-show.ts'
import { printSections } from './sections.ts'
import { readFiled, weighing } from './settle.ts'
import { isStanding, type Landed, landingsIn, leadOf, undosIn } from './undo-parts.ts'

const { headings, line, part } = handbackTexts

/** The parts in the short version, which the person reads, and behind them the line on the full one, which is kept. */
export function handbackParts($: EngineInterface): readonly EndPart[] {
  return [...partsOf($, false), { kind: 'section', name: handbackSteps.full, text: (facts) => keepFull($, facts) }]
}

type Part = Extract<EndPart, { readonly kind: 'section' }>

/**
 * Writes the closing message with nothing left out beside the work's other files, since the branch, the trees and the
 * conversation it is made from are gone when somebody asks for it. One that is given again is kept anew, since the branch may
 * be merged by then. A part that breaks costs itself alone.
 */
async function keepFull($: EngineInterface, facts: EndFacts): Promise<string> {
  const { call, folder, session } = facts
  // It is the person who opens the file, so no line in it is Claude's to carry out.
  const theirs = { ...facts, call: { ...call, caller: 'person' as const } }
  const lines = async ({ text }: Part): Promise<readonly string[]> => [(await text(theirs)) ?? '']
  const sections = partsOf($, true).map((one) => ({ name: one.name, lines: () => lines(one) }))
  const path = handbackFile(folder, session.name)
  const whole = `${await printSections($, call, 'end', sections)}\n`
  const unwritten = endUnwritten(await writeText($, call, path, whole))
  if (unwritten !== null) return handbackTexts.notKept(unwritten.text)
  return [handbackTexts.isShort, ...(call.caller === 'coordinator' ? [handbackTexts.fullAt(path)] : [])].join('\n\n')
}

function partsOf($: EngineInterface, isFull: boolean): readonly Part[] {
  /** The calls whose first part said all that the four behind it would. */
  const told = new WeakSet<Call>()
  const outcome = async (facts: EndFacts): Promise<string> => {
    const paragraph = isFull ? null : await inShort($, facts)
    if (paragraph !== null) told.add(facts.call)
    return paragraph ?? outcomeOf($, facts, isFull)
  }
  const unlessTold =
    (describe: (facts: EndFacts) => Promise<string | null>) =>
    (facts: EndFacts): Promise<string | null> =>
      told.has(facts.call) ? Promise.resolve(null) : describe(facts)
  return [
    { kind: 'section', name: handbackSteps.outcome, text: outcome },
    { kind: 'section', name: handbackSteps.wishes, text: (facts) => describeWishes($, facts) },
    { kind: 'section', name: handbackSteps.done, text: unlessTold((facts) => describeDone($, facts)) },
    { kind: 'section', name: handbackSteps.checked, text: unlessTold((facts) => checksOf($, facts, isFull)) },
    { kind: 'section', name: handbackSteps.yours, text: unlessTold((facts) => describeYours($, facts, isFull)) },
    { kind: 'section', name: handbackSteps.left, text: unlessTold((facts) => describeLeft($, facts, isFull)) },
    { kind: 'section', name: handbackSteps.unread, text: (facts) => describeUnread($, facts) },
    { kind: 'section', name: handbackSteps.amended, text: (facts) => describeAmended($, facts, isFull) },
    { kind: 'section', name: handbackSteps.unasked, text: (facts) => describeUnasked($, facts) },
    { kind: 'section', name: handbackSteps.byHand, text: (facts) => Promise.resolve(listOf(headings.byHand, notesOf(facts, 'by-hand'))) },
    { kind: 'section', name: handbackSteps.figures, text: unlessTold((facts) => describeFigures($, facts)) },
    { kind: 'section', name: handbackSteps.playback, text: (facts) => askPlayback($, facts) },
    { kind: 'section', name: handbackSteps.next, text: (facts) => Promise.resolve(nextOf(facts)) },
  ]
}

type Requirement = NonNullable<Plan['requirements']>[number]
/** `isForLook` is whether all of it was shown but a last step, which the person makes. */
type Judged = TableRow & { readonly isForLook: boolean }

/** The person ended the work here, in this call or in the one whose handback is given again. */
const isStopped = ({ endsWork, work }: EndFacts): boolean => endsWork !== null || work.end?.how === 'stopped'

/** The person ended the work between two sessions, when the last one was handed back long ago. */
const isBetween = ({ endsWork, session }: EndFacts): boolean => endsWork !== null && session.end !== null

/**
 * Each requirement with its state. What was passed on to a session of the plan is open again where the person ended the
 * work, since that session never comes.
 */
async function judge($: EngineInterface, facts: EndFacts): Promise<readonly Judged[]> {
  const { call, folder, plan, work } = facts
  if (plan === null) return []
  const { items: open } = await readOpen($, call, work.name)
  const isLost = ({ carried }: Requirement): boolean =>
    isStopped(facts) && plan.sessions.some(({ name }) => name === carried?.holder)
  return (await readTable($, folder, work, plan)).map((row) => ({
    ...row,
    state: row.state === 'carried' && isLost(row.requirement) ? 'open' : row.state,
    isForLook: row.state === 'proven' && stepOfPerson(row.requirement.id, open) !== undefined,
  }))
}

/** Those of one session. A requirement that names none is from a plan that has no sessions, so it is this one's. */
const ofSession = (all: readonly Judged[], session: string): readonly Judged[] =>
  all.filter(({ requirement }) => (requirement.session ?? session) === session)

/** How often each value stands in the list, in the order they first come. */
function count<T>(values: readonly T[]): readonly (readonly [T, number])[] {
  return [...new Set(values)].map((one) => [one, values.filter((value) => value === one).length] as const)
}

async function outcomeOf($: EngineInterface, facts: EndFacts, isFull: boolean): Promise<string> {
  const { work, session, plan, next } = facts
  const all = await judge($, facts)
  const own = ofSession(all, session.name)
  const lines: string[] = []
  if (!isBetween(facts)) {
    const builds = plan?.sessions.find(({ name }) => name === session.name)?.builds ?? null
    lines.push(handbackTexts.ended(session.name, builds))
    // The list of everything the person asked for says the same in their own words. A fault in it is told in its place.
    const isListed = !isFull && (await describeWishes($, facts).catch(() => null)) !== null
    if (own.length > 0 && !isListed) {
      const others = own.filter(({ isForLook }) => !isForLook)
      lines.push(handbackTexts.states(count(others.map(({ state }) => state)), own.length - others.length))
    }
  }
  if (isStopped(facts)) lines.push(handbackTexts.workStopped(work.name))
  else if (next === null) lines.push(handbackTexts.workDone(work.name))
  // In every other case an open requirement has kept the session open.
  const unmet = isStopped(facts) ? all.filter(({ state }) => state === 'open') : []
  if (unmet.length > 0) lines.push('', handbackTexts.unmet, ...unmet.map(({ requirement }) => line(requirement.statement)))
  return part(headings.outcome, lines)
}

/**
 * What the five parts say, in one paragraph, where the work was small: one session at the level `quick`, none behind it,
 * nothing left and nothing that the person holds. Else `null`, as where the person ended the work, since what was not built
 * is to be named then.
 */
async function inShort($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const { work, session, next } = facts
  const isAlone = work.sessions.length === 1 && next === null
  const isSmall = session.way === 'quick' && isAlone && !isStopped(facts) && !isPlanning(work, session.name)
  if (!isSmall || (await findLeft($, facts)).length > 0) return null
  const { items } = await readStanding($, facts)
  if (items.some(({ holder }) => holder === 'person')) return null
  const { changes, stands } = await findDone($, facts)
  const kinds = [...new Set(kindsIn(ofSession(await judge($, facts), session.name)))]
  const yours = await findYours($, facts)
  const rest = [
    // Where it stands, it is named with what is the person's to do.
    ...(stands === false && session.branch !== null ? [handbackTexts.gone(session.branch)] : []),
    kinds.length === 0 ? handbackTexts.noneShown : handbackTexts.shownBriefly(kinds),
    ...sayGate(facts),
    ...(await sayReaders($, facts)),
    ...(yours.length === 0 ? [handbackTexts.nothingYours] : yours),
  ]
  return handbackTexts.short(work.name, changes, rest, await findUpdates($, facts))
}

/** What landed in this session and stands, and what of an earlier session it took back. */
function changesOf({ lines, session }: EndFacts): { readonly own: readonly Landed[]; readonly takenBack: readonly Landed[] } {
  const undos = undosIn(lines)
  const landings = landingsIn(lines)
  const mine = lines.filter((one) => one.session === session.name)
  const landed = landingsIn(mine)
  const undone = undosIn(mine).map(({ landing }) => leadOf(landings, undos, landing)?.landed)
  return {
    own: landed.filter(({ commit }) => isStanding(undos, commit)),
    takenBack: landings.filter((one) => undone.includes(one) && !landed.includes(one) && !isStanding(undos, one.commit)),
  }
}

/** What Git says, or `null` where it cannot say it, so that a part still names what needs no Git. */
async function askOrNull<T>({ signal }: EndFacts['call'], asking: Promise<T>): Promise<T | null> {
  try {
    return await asking
  } catch (error) {
    if (signal.aborted) throw error
    return null
  }
}

/** Whether the session's own branch stands, or `null` where it has none and where Git gave no list. The sweep has run by now. */
async function hasBranch($: EngineInterface, { call, session }: EndFacts): Promise<boolean | null> {
  if (session.branch === null) return null
  const listed = await askOrNull(call, listBranches($, call.place.workspace))
  // A repository with a session's work has a branch, so an empty list is none that Git gave.
  if (listed === null || listed.branches.length === 0) return null
  return listed.branches.includes(session.branch)
}

const plannedIn = ({ plan }: EndFacts): Plan['sessions'] => (plan?.sessions ?? []).filter(({ state }) => state === 'planned')

/** The lines on what was done, and whether the session's branch stands, as `hasBranch` gives it, where any was. */
async function findDone(
  $: EngineInterface,
  facts: EndFacts,
): Promise<{ readonly changes: readonly string[]; readonly stands: boolean | null }> {
  const { folder, work, session, plan } = facts
  const { own, takenBack } = changesOf(facts)
  const items = plan?.items ?? []
  const byItem = (landings: readonly Landed[], say: typeof handbackTexts.change): readonly string[] =>
    [...new Set(landings.map(({ item }) => item))].map((id) =>
      say(items.find((item) => item.id === id)?.title ?? null, [
        ...new Set(landings.filter(({ item }) => item === id).flatMap(({ paths }) => paths)),
      ]),
    )
  const changes = [...byItem(own, handbackTexts.change), ...byItem(takenBack, handbackTexts.takenBack)]
  if (isPlanning(work, session.name)) {
    for (const { name, builds, specification } of plannedIn(facts)) {
      changes.push(handbackTexts.session(name, builds, specification === null ? null : `${folder}/${specification}`))
    }
  } else if (session.branch === null && changes.length === 0) {
    // Nothing lands where the session has no branch, so what was proven or built by the records says what was made.
    const helpers = (await readEntries($, agentsFolder(folder), asHelper)).items.map(({ value }) => value)
    const isMade = async (row: Judged): Promise<boolean> =>
      row.state === 'proven' || (await findMade($, facts, helpers, row))?.how === 'built'
    const rows = await Promise.all(ofSession(await judge($, facts), session.name).map(async (row) => ((await isMade(row)) ? [row.requirement.id] : [])))
    const made = items.filter(({ requirements }) => requirements.some((id) => rows.flat().includes(id)))
    changes.push(...made.map(({ title, paths }) => handbackTexts.change(title, paths)))
  }
  return { changes, stands: changes.length === 0 ? null : await hasBranch($, facts) }
}

async function describeDone($: EngineInterface, facts: EndFacts): Promise<string> {
  const { folder, work, session } = facts
  const { changes, stands } = await findDone($, facts)
  const where = changes.length === 0 ? [handbackTexts.nothingDone] : []
  if (stands !== null && session.branch !== null) {
    where.push('', (stands ? handbackTexts.onBranch : handbackTexts.gone)(session.branch))
  }
  return part(headings.done, [...changes, ...where, '', handbackTexts.files(folder, isPlanning(work, session.name))])
}

/** How each requirement was shown to hold that was, whole. */
const kindsIn = (judged: readonly Judged[]) =>
  judged.flatMap(({ requirement: { kind, evidence = [] }, state, isForLook }) => {
    const shown = kind ?? evidence.at(-1)?.kind
    return state === 'proven' && !isForLook && shown !== undefined ? [shown] : []
  })

/** What the project's own checks said, or nothing in a session without a branch, which builds nothing they could look at. */
function sayGate({ lines, session }: EndFacts): readonly string[] {
  const gate = lines.filter((one) => isOfKind(one, 'gateRan')).findLast((one) => one.session === session.name)
  if (gate === undefined) return session.branch === null ? [] : [handbackTexts.noGate]
  const later = lines.slice(lines.indexOf(gate) + 1)
  // One undo has a line for each commit it took back.
  const count = landingsIn(later).length + new Set(undosIn(later).map(({ revert }) => revert)).size
  return [handbackTexts.gate(gate) + (count === 0 ? '' : ` ${handbackTexts.sinceGate(count)}`)]
}

async function checksOf($: EngineInterface, facts: EndFacts, isFull: boolean): Promise<string> {
  const { folder, work, session } = facts
  if (isPlanning(work, session.name)) {
    const { items } = await readEntries($, agentsFolder(folder), asHelper)
    // The one that reads the note has read no plan. Its item is the session.
    const isRead = items.some(
      ({ value: { session: own, item, job, report } }) =>
        own === session.name && item !== own && job === 'read-plan' && report !== null,
    )
    return part(headings.checked, [handbackTexts.nothingBuilt, isRead ? handbackTexts.planRead : handbackTexts.noReader])
  }
  const all = await judge($, facts)
  const own = ofSession(all, session.name)
  const kinds = kindsIn(own)
  const held = own.filter(({ state, isForLook }) => state === 'proven' && !isForLook).map(({ requirement }) => requirement.statement)
  const forLook = own.filter(({ isForLook }) => isForLook).map(({ requirement }) => line(requirement.statement))
  const shown = kinds.length === 0 ? (forLook.length === 0 ? [handbackTexts.noneShown] : []) : [handbackTexts.shown(count(kinds))]
  const said = [...shown, ...(isFull ? held.map(line) : [])]
  if (forLook.length > 0) {
    const waits = handbackTexts.forLook(forLook.length)
    said.push(...(shown.length === 0 ? [] : ['']), ...(isFull ? [`${waits}:`, ...forLook] : [`${waits}.`]))
  }
  const unshown = all.filter(({ state }) => state === 'built').map(({ requirement }) => line(requirement.statement))
  if (unshown.length > 0 && (isFull || unshown.length <= namedAtMost)) said.push('', handbackTexts.unshown, ...unshown)
  else if (unshown.length > 0) said.push('', `${handbackTexts.unshown} ${String(unshown.length)}.`)
  said.push(...sayGate(facts).flatMap((one) => ['', one]))
  said.push(...(await sayReaders($, facts)).flatMap((one) => ['', one]))
  return part(headings.checked, said)
}

/**
 * Who read the work besides whoever built it, in one sentence, or none where a level that asks for readers had none. Where
 * the level became `quick` after a part was read, nobody has to read the others.
 */
async function sayReaders($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const atLast = await countLastReaders($, facts)
  if (atLast > 0) return [handbackTexts.readAtLast(atLast)]
  const readers = await countReaders($, facts)
  const isQuick = facts.session.way === 'quick'
  if (readers > 0) return [handbackTexts.readBy(readers, isQuick)]
  return isQuick ? [handbackTexts.noReader] : []
}

/** How many read or tried out something of this session and had their report accepted, or 0 where a file of it cannot be read. */
async function countReaders($: EngineInterface, { folder, session }: EndFacts): Promise<number> {
  if ((session.stages ?? []).length === 0) return 0
  try {
    const { readings, session: read } = await readStand($, folder)
    return new Set(readings.filter(({ stage }) => read.stages?.includes(stage)).map(({ reader }) => reader)).size
  } catch (error) {
    if (error instanceof FileShut) return 0
    throw error
  }
}

async function describeYours($: EngineInterface, facts: EndFacts, isFull: boolean): Promise<string> {
  const lines = [...(await findYours($, facts, isFull)), ...(await findUpdates($, facts))]
  return part(headings.yours, lines.length === 0 ? [handbackTexts.nothingYours] : lines)
}

async function findYours($: EngineInterface, facts: EndFacts, isFull = false): Promise<readonly string[]> {
  const { work, session, next } = facts
  const { items, unreadable } = await readStanding($, facts)
  const theirs = listEntries(
    sortEntries(items).waiting.filter(({ holder }) => holder === 'person'),
    (entry) =>
      next === null && outlives(entry)
        ? handbackTexts.listedYours(entry.text, entry.kind === 'question', leftName(work.name, entry.id))
        : line(entry.text),
    { isFull, isOver: next === null },
  )
  const lines = [...unreadable.map(nameFile), ...theirs]
  const { own, takenBack } = changesOf(facts)
  const { branch, base } = session
  if (branch !== null && base !== null && own.length + takenBack.length > 0 && (await hasBranch($, facts)) === true) {
    lines.push(handbackTexts.toMerge(branch, base, next?.name ?? null))
  }
  return lines
}

/**
 * The open entries of the ledger in the words the person reads. What was proposed to save in a plan is over with the work,
 * also where the person was asked about it.
 */
async function readStanding($: EngineInterface, { call, work, next }: EndFacts): Promise<Gathered<LedgerEntry>> {
  const { items, unreadable } = await readOpen($, call, work.name)
  const standing = items.filter((entry) => next !== null || !isSavingsProposal(entry))
  return { items: standing.map((entry) => ({ ...entry, text: plainText(entry) })), unreadable }
}

/** How updates come by themselves, at the first handback on this computer alone. */
async function findUpdates($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const { call, work, session } = facts
  const { items: works } = await findAllWorks($, call.place.roots)
  const isFirst =
    !isBetween(facts) &&
    works.every((one) =>
      one.sessions.every(({ name, end }) => end === null || (one.name === work.name && name === session.name)),
    )
  return isFirst ? [handbackTexts.updates[await findWay($)]] : []
}

/** Where the person can change a setting of Claude Code's, by what this session is drawn on. */
export async function findWay($: EngineInterface): Promise<'app' | 'terminal' | 'either'> {
  const surfaces = await $.session.surfaces()
  if (surfaces.includes('desktop')) return 'app'
  return surfaces.includes('terminal') ? 'terminal' : 'either'
}

async function describeLeft($: EngineInterface, facts: EndFacts, isFull: boolean): Promise<string> {
  const lines = await findLeft($, facts, isFull)
  const none = facts.next === null ? handbackTexts.nothingLeft : handbackTexts.nothingBeside
  return part(headings.left, lines.length === 0 ? [none] : lines)
}

/** Whether the item was given up, or nothing of what it was to meet is wanted any more. */
function isLeftOut({ dropped, requirements }: PlannedItem, plan: Plan | null): boolean {
  const isOut = (id: string): boolean =>
    plan?.requirements?.some((one) => one.id === id && (one.dropped !== undefined || one.notBuilt !== undefined)) === true
  return dropped !== undefined || (requirements.length > 0 && requirements.every(isOut))
}

async function findLeft($: EngineInterface, facts: EndFacts, isFull = false): Promise<readonly string[]> {
  const { call, folder, work, session, plan, next } = facts
  const [ledger, closed, turnedDown, unlanded, agents, unread, untried] = await Promise.all([
    readStanding($, facts),
    findClosedByWord($, facts),
    findTurnedDown($, facts),
    askOrNull(call, unlandedWork($, call, work.name)),
    readEntries($, agentsFolder(folder), asHelper),
    findUnread($, { folder, work: work.name, session }),
    findUntried($, facts, isFull),
  ])
  const isSession = (holder: string | undefined): boolean => plan?.sessions.some(({ name }) => name === holder) === true
  const { waiting, letStand, ownFaults } = sortEntries(ledger.items)
  const entries = listEntries(
    waiting
      // An agent that waits to start, and a path an agent held, end with the session.
      .filter(({ kind, holder }) => holder !== 'person' && kind !== 'claim' && !agentKinds.includes(kind))
      // Once the work has ended, nobody waits for an action or for an agent's question any more.
      .filter((entry) => next !== null || outlives(entry))
      // A session of a work that has ended comes no more.
      .map((entry) => (next === null && isSession(entry.holder) ? { ...entry, holder: 'coordinator' } : entry)),
    ({ id, text, holder }) => {
      return next === null
        ? handbackTexts.listed(text, holder === 'coordinator' ? null : holder, leftName(work.name, id))
        : handbackTexts.held(text, holder, isSession(holder))
    },
    { isFull, isOver: next === null },
  )
  const nameOf = ({ id, text }: LedgerEntry): string => (next === null ? handbackTexts.listed(text, null, leftName(work.name, id)) : line(text))
  const byPerson = letStand.filter(({ holder }) => holder !== nobody)
  const byClaude = letStand.filter(({ holder }) => holder === nobody)
  const kept = [
    ...(byPerson.length === 0
      ? []
      : [handbackTexts.letStand(byPerson.length, isFull || byPerson.length <= namedAtMost ? byPerson.map(nameOf) : [])]),
    ...(closed[0] === undefined ? [] : [isFull ? handbackTexts.allClosedByWord(closed) : handbackTexts.closedByWord(closed.length, closed[0])]),
    ...(turnedDown.length === 0 ? [] : [handbackTexts.turnedDown(turnedDown, next === null)]),
    ...(byClaude.length === 0 ? [] : [handbackTexts.leftOutside(byClaude.map(nameOf), next === null)]),
    ...(ownFaults.length === 0 ? [] : [handbackTexts.ownFaults(ownFaults.length, isFull ? ownFaults.map(nameOf) : [])]),
  ]
  // What the person or somebody outside took over is left for as long as its step in the ledger is open.
  const carried = (await judge($, facts))
    .filter(({ requirement, state }) => state === 'carried' && isSession(requirement.carried?.holder))
    .map(({ requirement: { statement, carried: to } }) => handbackTexts.held(statement, to?.holder ?? '', true))
  const recordOf = (agent: string | null): Helper | undefined => agents.items.find(({ value }) => value.name === agent)?.value
  const itemOf = (agent: string | null): Parameters<typeof handbackTexts.agent>[1] => {
    const item = plan?.items?.find(({ id }) => id === recordOf(agent)?.item)
    if (item === undefined) return null
    return { title: item.title, isLeftOut: isLeftOut(item, plan), hasLanded: item.landed !== undefined }
  }
  const trees = unlanded?.map((one) =>
    [
      handbackTexts.agent(one, itemOf(one.agent)),
      handbackTexts.stays(recordOf(one.agent)?.keptAt !== undefined),
      ...(next === null && one.branch !== null ? [handbackTexts.branch(one.branch, one.commit !== null)] : []),
    ].join(' '),
  )
  // The next one stands under how it goes on, and in a session that only plans each stands under what was done.
  const planned =
    next === null || isPlanning(work, session.name)
      ? []
      : plannedIn(facts)
          .filter(({ name }) => name !== next.name)
          .map(({ name, builds }) => handbackTexts.session(name, builds, null))
  const stays = (facts.stays ?? [])
    .filter(({ agent }) => unlanded?.some((one) => one.agent === agent) !== true)
    // Orchestra's own sentences, where Git's words or a list may stand on lines below, which belong to the same entry.
    .map(({ agent, text }) => handbackTexts.copy(itemOf(agent), text.replaceAll('\n', '\n  ')))
  const reports = unread.items.map(({ name, round }) => handbackTexts.notLookedAt(name, reportPage(folder, name, round)))
  const left = [...entries, ...kept, ...reports, ...untried, ...carried, ...(trees ?? [handbackTexts.unknownWork]), ...stays, ...planned]
  return [...[...ledger.unreadable, ...unread.unreadable].map(nameFile), ...left]
}

/** What matters less stands behind. What nobody weighed may matter, so it stands before what somebody called small. */
const byWeight: readonly LedgerEntry['class'][] = ['important', undefined, 'minor', 'optional']

/**
 * The texts of the findings that this session closed on the person's word, what matters most first. One that they were asked
 * about by itself is a question by then, and what was found of the plan or proposed to save was never in the result.
 */
async function findClosedByWord($: EngineInterface, { folder, session }: EndFacts): Promise<readonly string[]> {
  const { items } = await readLines($, ledgerFolder(folder), asLedgerLine)
  return closedAs('ruled', items, session)
    .toSorted((one, other) => byWeight.indexOf(one.class) - byWeight.indexOf(other.class))
    .map(plainText)
}

/** The findings on the result that this session closed so, as they stood. */
const closedAs = (how: string, lines: readonly LedgerLine[], session: Session): readonly LedgerEntry[] => {
  const isInWindow = isWithin(session)
  return lines
    .flatMap((line, at) => (line.event === 'close' && line.how === how && isInWindow(line) ? openEntries(lines.slice(0, at)).filter(({ id }) => id === line.id) : []))
    .filter((entry) => entry.kind === 'finding' && !isPlanPoint(entry) && !isSavingsProposal(entry))
}

/**
 * What agents found in work of the coordinator's own and it closed as no fault on its own word: no accepted check says
 * anything of it. A suggestion claims no fault. What the reader of a part found is about that part, and any other about all.
 */
async function findTurnedDown($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const { folder, session, plan } = facts
  const made = changesOf(facts).own.flatMap(({ agent, item }) => (agent === null ? [item] : []))
  if (made.length === 0) return []
  const { items } = await readLines($, ledgerFolder(folder), asLedgerLine)
  const closed = closedAs('not a defect', items, session).filter((entry) => entry.from !== undefined && entry.class !== 'optional')
  if (closed.length === 0) return []
  const [filed, agents] = await Promise.all([readFiled($, folder), readEntries($, agentsFolder(folder), asHelper)])
  const weigh = weighing({ ...filed, lines: items })
  const isOwn = ({ item, stage, from = '' }: LedgerEntry): boolean => {
    const reader = agents.items.find(({ value }) => value.name === from.split(' ')[0])?.value
    const about = item ?? (stage === undefined ? undefined : reader?.item)
    const part = plan?.items?.find((one) => one.id === about && !isStage(one))
    return part === undefined || made.includes(part.id)
  }
  return closed.filter((entry) => isOwn(entry) && weigh(entry.id).newest === undefined).map(plainText)
}

/**
 * What the agents of the session could not check, by their accepted reports: a line for what the last one of an agent
 * names, and one for what only those before it do. A judgement takes in the rounds before it that nobody judged.
 */
async function findUntried($: EngineInterface, { call, folder, session, lines }: EndFacts, isFull: boolean): Promise<readonly string[]> {
  // Of a report that was judged twice the later word counts.
  const judged = new Map(
    lines
      .filter((one) => isOfKind(one, 'judged'))
      .filter((one) => one.session === session.name)
      .map((one) => [`${one.agent} ${String(one.round)}`, one]),
  )
  const all = [...judged.values()]
  const said = [...new Set(all.map(({ agent }) => agent))].map(async (agent) => {
    const own = all.filter((one) => one.agent === agent).sort((one, other) => other.round - one.round)
    // The newest first.
    const rounds = own.flatMap(({ round, verdict }, index) =>
      verdict === 'accepted' ? Array.from({ length: round - (own[index + 1]?.round ?? 0) }, (_, back) => round - back) : [],
    )
    const read = await Promise.all(rounds.map((round) => readJson($, reportFile(folder, agent, round), asReport)))
    const found = untriedIn(read.flatMap((one) => (one.kind === 'found' ? [one.value] : [])))
    const pageOf = (round = 0): string => reportPage(folder, agent, round)
    const last = found.find(({ round }) => round === rounds[0])
    const before = found.filter((one) => one !== last)
    const count = before.reduce((sum, one) => sum + one.count, 0)
    const pages = [...before.map(({ round }) => round).reverse(), rounds[0]].map(pageOf)
    return {
      shut: read.flatMap((one) => (one.kind === 'unreadable' ? [nameFile(one.file)] : [])),
      pages: count === 0 ? [pageOf(last?.round)] : pages,
      lines: [
        ...(last === undefined ? [] : [handbackTexts.untried(agent, last.count, pageOf(last.round))]),
        ...(count === 0 ? [] : [handbackTexts.untriedBefore(agent, count, pages)]),
      ],
    }
  })
  const agents = await Promise.all(said)
  const named = agents.filter((one) => one.lines.length > 0)
  return [
    ...agents.flatMap(({ shut }) => shut),
    ...(isFull ? named.flatMap((one) => one.lines) : named.length === 0 ? [] : [handbackTexts.untriedBy(named.length, call.caller === 'coordinator' ? named.flatMap((one) => one.pages) : null)]),
  ]
}

async function describeAmended($: EngineInterface, facts: EndFacts, isFull: boolean): Promise<string | null> {
  const { folder, work, session, plan } = facts
  const { items, unreadable } = await readLines($, amendmentsFile(folder), asAmendment)
  // Those of a session that only plans repaired drafts, before the person approved the plan as it stands.
  const own = isPlanning(work, session.name)
    ? []
    : items.filter(isWithin(session))
  // The list of everything the person asked for has said of these that they left them out.
  const isListed = !isFull && own.length > 0 && (await describeWishes($, facts).catch(() => null)) !== null
  const isWish = (id: string): boolean =>
    readSource(plan?.requirements?.find((one) => one.id === id)?.source ?? '')?.sentences.some((number) => plan?.context?.includes(number) !== true) === true
  const isTold = ({ decidedBy, changes }: Amendment): boolean =>
    isListed && decidedBy === 'person' && changes.every(({ built, requirement }) => built === null && isWish(requirement))
  const lines = [...unreadable.map(nameFile), ...own.filter((one) => !isTold(one)).map(handbackTexts.amended)]
  return lines.length === 0 ? null : part(headings.amended, lines)
}

const isWithin =
  ({ start, end }: Session) =>
  ({ at }: { readonly at: string }): boolean =>
    Date.parse(at) >= Date.parse(start) && (end === null || Date.parse(at) <= Date.parse(end))

/**
 * What was noted as done without being asked, and behind it each saving that Claude applied by itself, whose place is the
 * ledger alone. A ledger that cannot be read is named with what is left.
 */
async function describeUnasked($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const { items } = await readLines($, ledgerFolder(facts.folder), asLedgerLine)
  const proposed = items.flatMap((one) => (one.event === 'open' && isSavingsProposal(one) ? [one.id] : []))
  const applied = items.filter(isWithin(facts.session)).flatMap((one) =>
    one.event === 'close' && one.how === 'not a defect' && proposed.includes(one.id) ? (/^applied: *(\S.*)$/is.exec(one.evidence)?.[1] ?? []) : [],
  )
  return listOf(headings.unasked, [...notesOf(facts, 'unasked'), ...applied])
}

/** The session's entries of one kind that nothing replaced. */
const notesOf = ({ lines, session }: EndFacts, kind: 'unasked' | 'by-hand'): readonly string[] =>
  standingNotes(lines, session.name)
    .filter(({ note }) => note === kind)
    .map(({ text }) => text)

const listOf = (heading: string, texts: readonly string[]): string | null => (texts.length === 0 ? null : part(heading, texts.map(line)))

/**
 * The heading under which Claude writes the playback, where the person had read no reply before the work was opened, or where
 * nothing says whether they had. A playback belongs to the first conversation of the work's first session, so none of a later
 * one has it. Whoever typed `end` reads this answer as it stands.
 */
async function askPlayback($: EngineInterface, { call, work }: EndFacts): Promise<string | null> {
  if (call.caller !== 'coordinator' || work.sessions.flatMap(({ conversations }) => conversations).length > 1) return null
  const { value: hadReplied = false } = await $.state.get({ plugin: 'orchestra', key: 'hadReplied' })
  return hadReplied ? null : part(headings.playback, [handbackTexts.playback(await isByScript($))])
}

function nextOf({ call, next }: EndFacts): string | null {
  if (next === null) return null
  const folder = call.place.workspace.split('/').at(-1) ?? ''
  return part(headings.next, [handbackTexts.next(next.name, next.builds ?? null), '', handbackTexts.fromPhone(folder)])
}
