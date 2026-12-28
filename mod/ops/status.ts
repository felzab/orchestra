import type { EngineInterface } from 'claude-code'
import { sortEntries } from '../core/left-entries.ts'
import { StepFailed } from '../core/fault.ts'
import { findOpenSession } from '../core/holder.ts'
import {
  agentsFolder,
  heldFile,
  ledgerFolder, policiesFolder, sessionCacheFolder,
  workFile,
  workFolder
} from '../core/paths.ts'
import {
  asHelper,
  asLedgerLine, asPolicy, asWaitingEntry,
  asWork, openEntries,
  type LedgerEntry, type WaitingEntry,
  type Work
} from '../core/records.ts'
import type { Answer, Call, Gathered, Operation, Outcome, Scope, Section } from '../core/types.ts'
import { longest } from '../events/watch.ts'
import { goesOnByItself } from '../events/week-stop.ts'
import { runs } from '../io/agents.ts'
import { findWaiting, stillOpen, type WaitingPage } from '../io/asked.ts'
import { readRefused, readSettings } from '../io/config.ts'
import { health } from '../io/health.ts'
import { isHolder, readHeld } from '../io/holder.ts'
import { findPagesFolder } from '../io/page-file.ts'
import { readEntries, readJson, readLines } from '../io/store.ts'
import { waitingPlace } from '../io/waiting.ts'
import { readStand, type WeekStand } from '../io/week-held.ts'
import { describeWork, readState } from '../io/work.ts'
import { findBothWorks, findShut } from '../io/works.ts'
import { healthTexts } from '../text/health.ts'
import { namedAtMost } from '../text/end-waiting.ts'
import { entryTexts, listLeftEntries } from '../text/entries.ts'
import { statusTexts } from '../text/status.ts'
import { workTexts } from '../text/work.ts'
import { agentKinds, agentsSection, findAgents } from './agents-section.ts'
import { stagesOf } from './begin.ts'
import { branchSection } from './branch-section.ts'
import { sayStand } from './end-check.ts'
import { endBeside } from './estimate.ts'
import { isShort, printSections, tellFault } from './sections.ts'
import { leftSection } from './left-section.ts'

export function status($: EngineInterface): Operation {
  return {
    name: 'status',
    summary: 'Prints where the work stands',
    input: {
      type: 'object',
      properties: { full: { type: 'boolean', description: statusTexts.fullField } },
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: (call) => runStatus($, call),
    byHand: [`${statusTexts.readStateFiles}: work.json, held/ and log/.`],
  }
}

/**
 * What `status` prints in full, in this order. The person who typed it reads first what waits for them and what goes on, and no
 * id, commit or folder, and no version, but where one has a fault to tell.
 */
function sections($: EngineInterface, call: Call): readonly Section[] {
  // Each is read once for all the sections, since the one opens the record of every work there is and the other asks git.
  const both = findBothWorks($, call)
  const works = both.then(({ here }) => here)
  const allWorks = both.then(({ all }) => all)
  const settings = readSettings($, call)
  return [
    { name: 'work', lines: async () => [...(await describeHere($, call, works)), ...(await describePass($))] },
    stagesSection(both),
    { name: 'waiting', lines: () => describeWaiting($, call, works) },
    agentsSection($, works, settings),
    // What an ended work left is named too, and so is the branch of an ended session.
    leftSection($, allWorks, settings),
    branchSection($, allWorks),
    { name: 'stored yeses', lines: () => describePolicies($, call) },
    { name: 'health', lines: () => describeHealth(call, health($, works, settings)) },
  ]
}

async function runStatus($: EngineInterface, call: Call): Promise<Outcome> {
  if (!isShort(call)) return { kind: 'ran', text: await printSections($, call, 'status', sections($, call)) }
  const text = await printSections($, call, 'status', shortSections($, call))
  const hasMore = text !== statusTexts.noWork || (await holdsMore($, call))
  return { kind: 'ran', text: hasMore ? `${text}\n\n${statusTexts.isShort}` : text }
}

/** Whether the full version has more to say of a folder without a work: what ended works left, a stored yes or a pass. */
async function holdsMore($: EngineInterface, call: Call): Promise<boolean> {
  const [left, ...others] = await Promise.all([findLeft($, call), describePolicies($, call), describePass($)])
  return [left.items, left.faults, ...others].some(({ length }) => length > 0)
}

/** The stages still to be built in this folder, for whoever looks between two of them. */
function stagesSection(both: ReturnType<typeof findBothWorks>): Section {
  return {
    name: 'next stages',
    lines: async ({ place }) => {
      const { here, all } = await both
      const named = stagesOf(all.items, place.workspace).map(({ name, stage }) => statusTexts.nextStage(name, stage, here.items.length === 0))
      return named.length === 0 ? [] : [named.join('\n\n')]
    },
  }
}

// A file that cannot be read costs the other sections nothing. The health block names it.

async function describeHere(
  $: EngineInterface,
  scope: Call,
  works: Promise<Gathered<Work>>,
): Promise<readonly string[]> {
  // Begun before the other files are read, so that one that does not come back costs one wait.
  const naming = endBeside($, scope, 'status')
  const here = await findHere($, scope, works)
  if (here.kind === 'closed') return [here.said]
  const { work, title, isThisOne } = here
  const isStopped = (findOpenSession(work)?.stoppedAt ?? null) !== null
  // Of the two stops the person's own is said alone, and only the conversation that works here knows how the week stands.
  const week = isThisOne && !isStopped ? await readStand($, scope) : null
  const holds = isStopped
    ? statusTexts.stopStands
    : week?.isHeld === true
      ? statusTexts.weekHolds(week.share, week.stop, week.resetsAt, await goesOnByItself($, week))
      : null
  const isPlain = scope.caller === 'person'
  const isAlone = (await works).items.every((one) => one.name === work.name)
  const [stand, state, end] = await Promise.all([sayStand($, scope.place, work).catch(() => null), readState($, scope, work), naming])
  const opening = isPlain ? await openPlainly($, scope, work, { title, isThisOne, isAlone, said: { stand, holds, end } }) : null
  return [
    ...(opening === null ? [] : [...opening, '']),
    statusTexts.workHeading,
    `- ${describeWork(state, scope)}`,
    statusTexts.worksHere(title, isThisOne),
    ...(isPlain ? [] : [stand, holds, end].flatMap((one) => (one === null ? [] : [`- ${one}`]))),
  ]
}

/** The work of this folder, or what is said in its place. `ended` is the folder's last work where that is over. */
type Here =
  | { readonly kind: 'closed'; readonly said: string; readonly ended: Work | null }
  | { readonly kind: 'open'; readonly work: Work; readonly title: string | null; readonly isThisOne: boolean }

async function findHere($: EngineInterface, scope: Call, works: Promise<Gathered<Work>>): Promise<Here> {
  const closed = (said: string, ended: Work | null = null): Here => ({ kind: 'closed', said, ended })
  const notKnown = (path: string): Here => closed(isShort(scope) ? statusTexts.short.notKnown : statusTexts.workNotKnown(path))
  const held = await readHeld($, scope)
  if (held.kind === 'missing') return closed(statusTexts.noWork)
  if (held.kind === 'unreadable') return notKnown(heldFile(scope.place))
  const { work: name, title } = held.value
  const path = workFile(workFolder(scope.place.roots, name))
  const shut = findShut(scope, name, (await works).unreadable)
  if (shut !== undefined) return notKnown(shut.path)
  const work = await readJson($, path, asWork)
  if (work.kind === 'unreadable') return notKnown(path)
  if (work.kind === 'missing') return closed(statusTexts.noWork)
  // A finished work stands in no folder any more.
  if (work.value.end !== null) {
    const goesOn = stagesOf([work.value], scope.place.workspace).length > 0
    return closed((goesOn ? statusTexts.stageEnded : statusTexts.workEnded)(name, work.value.end.at), work.value)
  }
  if (work.value.workspace !== scope.place.workspace) return closed(workTexts.elsewhere(name, work.value.workspace))
  return { kind: 'open', work: work.value, title, isThisOne: isHolder(scope, held.value) }
}

/** What a typed `status` opens with needs beside the work. `isAlone` is whether no other work stands in the folder. */
interface Around {
  readonly title: string | null
  readonly isThisOne: boolean
  readonly isAlone: boolean
  /** How far the work is, what holds it back and when it is done, each `null` where nothing can be said of it. */
  readonly said: { readonly stand: string | null; readonly holds: string | null; readonly end: string | null }
}

/** What the person who typed the command reads first: how far the work is, then what waits for them, and the rest behind it. */
async function openPlainly(
  $: EngineInterface,
  scope: Call,
  work: Work,
  { title, isThisOne, isAlone, said: { stand, holds, end } }: Around,
): Promise<readonly string[]> {
  const [waits, agents] = await Promise.all([findForPerson($, scope, work, isThisOne), isThisOne ? countAgents($, scope, work.name) : null])
  const { page, questions, steps, findings } = waits
  // How far the work is says so already.
  const isToldOf = stand !== null && agents?.isWhole === true && agents.count > 0
  const said = [
    page === null ? stand : null,
    statusTexts.waitsForYou({
      ...{ questions, steps, findings, isWhole: waits.isWhole, isBesidePage: page !== null },
      work: isAlone ? null : work.name,
    }),
    agents === null ? statusTexts.atWorkThere(work.name, title) : isToldOf ? null : statusTexts.atWork(agents.count, agents.isWhole),
    waits.isWhole && agents?.isWhole !== false ? null : statusTexts.notAllRead,
    holds,
    end,
  ]
  return [...(page === null ? [] : [stand, page]), said.filter((one) => one !== null).join(' ')].filter((one) => one !== null)
}

/** How many agents of the work run, and whether every record was read. */
async function countAgents($: EngineInterface, { place }: Scope, work: string) {
  const { items, unreadable } = await readEntries($, agentsFolder(workFolder(place.roots, work)), asHelper)
  const running = await Promise.all(items.map(({ value }) => runs($, value)))
  return { count: running.filter(Boolean).length, isWhole: unreadable.length === 0 }
}

/** What of this work waits for the person, for whoever says it by its number: the page, on lines of its own, and the rest. */
async function findForPerson($: EngineInterface, { place }: Scope, work: Work, isHere: boolean) {
  const { page, own, isWhole } = await readForPerson($, place, work, isHere)
  const [questions = 0, findings = 0] = ['question', 'finding'].map((one) => own.filter(({ kind }) => kind === one).length)
  return { page, questions, findings, steps: own.length - questions - findings, isWhole }
}

/**
 * What of this work and of those that have ended waits for the person: the page, on lines of its own, and in `own` each other
 * entry, but for what they let stand. `isWhole` is whether all of it could be read. `work` is `null` where none stands here.
 */
async function readForPerson($: EngineInterface, place: Scope['place'], work: Work | null, isHere: boolean) {
  const none = { items: [], unreadable: [] }
  const folder = work === null ? null : workFolder(place.roots, work.name)
  const [ledger, left, asked] = await Promise.all([
    folder === null ? none : readLines($, ledgerFolder(folder), asLedgerLine),
    readLeft($, place).catch(() => null),
    // The page of a session that has ended waits on. The open session is the newest.
    folder === null || work === null ? none : findWaiting($, folder, work.sessions.toReversed().map(({ name }) => name)),
  ])
  const open = openEntries(ledger.items)
  const pages = await Promise.all(
    asked.items.map(async (one) => ({ page: one, items: folder === null ? [] : await stillOpen($, folder, one, { items: open, unreadable: ledger.unreadable }) })),
  )
  const { page, items: onPage = [] } = pages.find(({ items }) => items.length > 0) ?? {}
  // A later round that was not published leaves the link at an earlier one, and no file says so.
  const file =
    page === undefined || work === null || (page.link !== null && page.round === 1) ? null : await findPageFile($, place, work.name, page)
  const isTheirs = ({ holder }: LedgerEntry): boolean => holder === 'person'
  const { waiting: ofEnded } = sortLeft(left?.items ?? [])
  const own: readonly (LedgerEntry & { readonly work?: string })[] = [
    ...sortEntries(open).waiting.filter(({ id }) => !onPage.some(({ entry }) => entry === id)).filter(isTheirs),
    ...ofEnded.filter(isTheirs),
  ]
  const unread = [ledger, left, asked].flatMap((one) => one?.unreadable ?? [])
  return {
    page:
      page === undefined
        ? null
        : statusTexts.pageWaits(onPage.length, page.link, file, {
            isHere,
            isOfEarlier: page.session !== work?.sessions.at(-1)?.name,
            isWhole: ledger.unreadable.length === 0,
            // Without an entry orchestra does not know of an answer in the chat.
            mayBeAnswered: onPage.some(({ entry }) => typeof entry !== 'string'),
          }),
    own,
    /** What ended works left with Claude, who does nothing about it before the person says so. */
    onceSaid: ofEnded.filter(({ holder }) => holder === 'coordinator'),
    isWhole: left !== null && unread.length === 0,
  }
}

/** The file of a page, or `null` where another conversation built it in a folder of its own. */
async function findPageFile(
  $: EngineInterface,
  { roots }: Scope['place'],
  work: string,
  { page, session, round }: WaitingPage,
): Promise<string | null> {
  const path = `${await findPagesFolder($, sessionCacheFolder(roots, work, session))}/${page}-${String(round)}.html`
  return (await $.fs.exists(path)) ? path : null
}

/** The health block, without the versions and the folders for the person, who reads of one only where a line names its fault. */
async function describeHealth(call: Call, block: Section): Promise<readonly string[]> {
  const lines = await block.lines(call)
  if (call.caller !== 'person') return lines
  const { data, cache } = call.place.roots
  const sound = statusTexts.folders(data, cache)
  const left = lines.filter((line) => !sound.includes(line) && !line.startsWith(statusTexts.versionsAre))
  return left.length === 1 ? [] : left
}

// The short version

/** What of the short version more than one of its parts needs, each read once. */
interface Short {
  readonly here: Here
  /** How far the work is, or `null` where nothing can be said of it. */
  readonly stand: string | null
  readonly others: readonly Work[]
  /** Only the conversation that works here knows its agents, and how the week stands. */
  readonly agents: Awaited<ReturnType<typeof findAgents>> | null
  readonly week: { readonly stand: WeekStand; readonly isByItself: boolean } | null
  readonly isStopped: boolean
}

/** What the person who typed `status` alone reads: what is true, what waits for them, what comes next, and any fault. */
function shortSections($: EngineInterface, call: Call): readonly Section[] {
  // Begun before the files are read, so that one that does not come back costs one wait.
  const naming = endBeside($, call, 'status')
  const both = findBothWorks($, call)
  const works = both.then(({ here }) => here)
  const settings = readSettings($, call)
  const facts = readShort($, call, works)
  const needs = facts.then((one) => findNeeds($, call, one))
  return [
    { name: 'work', lines: async () => [openShort(await facts)] },
    stagesSection(both),
    { name: 'waiting', lines: async () => sayNeeds(await facts, await needs) },
    { name: 'agents', lines: async () => sayNext(await facts, await needs.catch(() => null), await naming) },
    { name: 'health', lines: () => sayFaults(call, health($, works, settings)) },
  ]
}

async function readShort($: EngineInterface, call: Call, works: Promise<Gathered<Work>>): Promise<Short> {
  const [here, { items }] = await Promise.all([findHere($, call, works), works])
  const standing = here.kind === 'open' ? here.work : here.ended
  const others = items.filter(({ name }) => name !== standing?.name)
  if (here.kind === 'closed') return { here, stand: null, others, agents: null, week: null, isStopped: false }
  const isStopped = (findOpenSession(here.work)?.stoppedAt ?? null) !== null
  const [stand, agents, ofWeek] = await Promise.all([
    sayStand($, call.place, here.work).catch(() => null),
    here.isThisOne ? findAgents($, workFolder(call.place.roots, here.work.name)) : null,
    here.isThisOne && !isStopped ? readStand($, call) : null,
  ])
  const week = ofWeek?.isHeld === true ? { stand: ofWeek, isByItself: ofWeek.share >= ofWeek.stop && (await goesOnByItself($, ofWeek)) } : null
  return { here, stand, others, agents, week, isStopped }
}

/** What is true now: how far the work is. */
function openShort({ here, stand, others }: Short): string {
  const { short } = statusTexts
  const beside = others.length === 0 ? [] : [short.others(others.map(({ name }) => name))]
  if (here.kind === 'closed') return [here.said, ...beside].join(' ')
  return [short.isOpen(here.work.name), ...(stand === null ? [] : [stand]), ...beside].join(' ')
}

/** What waits for the person, a line each. `isOwn` is whether any of it is of the work at hand, and `isWhole` whether all could be read. */
interface Needs {
  readonly lines: readonly string[]
  readonly isOwn: boolean
  readonly isWhole: boolean
  /** Whether ended works left something with Claude, which the full version names. */
  readonly isLeft: boolean
}

async function findNeeds($: EngineInterface, call: Call, facts: Short): Promise<Needs> {
  const { short } = statusTexts
  const { here, agents, isStopped, week } = facts
  const work = here.kind === 'open' ? here.work : null
  const { page, own, onceSaid, isWhole } = await readForPerson($, call.place, work, here.kind === 'open' && here.isThisOne)
  const ofKind = (isWanted: (kind: string) => boolean) => own.filter(({ kind }) => isWanted(kind))
  const say = (entry: (typeof own)[number]): string => short.of(entry.text, entry.work ?? null)
  const found = ofKind((kind) => kind === 'finding')
  const toDecide =
    found.length > namedAtMost
      ? [short.manyToDecide(found.length, found.filter((one) => one.class === 'important').length)]
      : found.map((one) => short.toDecide(one.text, one.work ?? null))
  // One that waits for another agent is as sound as that one.
  const silent = (agents?.running ?? []).flatMap(({ quiet, waitsFor }) =>
    quiet !== null && waitsFor !== 'agent' && quiet * 60_000 >= (waitsFor === null ? longest.atWork : longest.waiting) ? [quiet] : [],
  )
  const ofWork = [
    ...(silent.length === 0 ? [] : [short.noSign(Math.min(...silent))]),
    ...(isStopped ? [short.isStopped] : []),
    ...(week === null || week.isByItself ? [] : [week.stand.share < week.stand.stop ? short.weekAnew : short.weekHolds(week.stand.share, week.stand.stop, week.stand.resetsAt)]),
  ]
  return {
    lines: [
      ...new Set([
        ...(page === null ? [] : [page]),
        ...ofKind((kind) => kind === 'question').map(say),
        ...ofKind((kind) => kind !== 'question' && kind !== 'finding').map(say),
        ...toDecide,
        ...ofWork,
        // Beside a work it would ask for a yes that this very work may come from.
        ...(onceSaid.length === 0 || work !== null ? [] : [short.onceSaid(onceSaid.map(({ text }) => text))]),
      ]),
    ],
    isOwn: page !== null || ofWork.length > 0 || own.some((entry) => entry.work === undefined),
    isWhole,
    isLeft: onceSaid.length > 0,
  }
}

function sayNeeds({ here, others }: Short, { lines, isWhole, isLeft }: Needs): readonly string[] {
  const { short } = statusTexts
  if (lines.length === 0 && isWhole && here.kind === 'closed') return []
  if (lines.length === 0) return [short.needs, isWhole ? short.nothing(here.kind === 'open' && here.isThisOne, others.length === 0 && !isLeft) : short.notAnyKnown]
  return [short.needs, ...lines.map(short.need), ...(isWhole ? [] : [short.notAll])]
}

/** Who is at work, and when it is done, where a time was told. */
function sayNext({ here, stand, agents, week, isStopped }: Short, needs: Needs | null, end: string | null): readonly string[] {
  if (here.kind === 'closed') return []
  const { short } = statusTexts
  const said: string[] = []
  if (agents === null) {
    // After a stop the way on stands with the needs already.
    said.push(statusTexts.atWorkThere(here.work.name, here.title), ...(isStopped ? [] : [short.goOnHere]))
  } else {
    const { length: running } = agents.running
    // How far the work is says so already, but where nothing else comes next.
    if (running > 0 && (stand === null || end === null)) said.push(statusTexts.atWork(running, true))
    if (!agents.isWhole) said.push(short.notKnownWhoWorks)
    else if (running === 0) {
      const isHeld = isStopped || week !== null
      said.push(short.nobodyWorks, ...(isHeld || needs === null ? [] : [needs.isOwn ? short.onceDone : short.writeOn]))
    }
  }
  if (week?.isByItself === true && week.stand.resetsAt !== null) said.push(short.weekByItself(week.stand.share, week.stand.stop, week.stand.resetsAt))
  if (end !== null) said.push(end)
  return [short.next, said.join(' ')]
}

/** That orchestra had a fault, and that something of its own cannot be used, a sentence each. What is only set stands in the full version. */
async function sayFaults(call: Call, block: Section): Promise<readonly string[]> {
  const isSet = (line: string): boolean => [statusTexts.modeIs, statusTexts.sandbox, statusTexts.windowIs].some((one) => line.startsWith(one))
  const lines = (await describeHealth(call, block)).slice(1).filter((line) => !isSet(line))
  const isFault = (line: string): boolean => line.startsWith(statusTexts.faultsAre)
  const { ownFault, unsound } = statusTexts.short
  return [...(lines.some(isFault) ? [ownFault] : []), ...(lines.every(isFault) ? [] : [unsound])]
}

/** The line on a pass that no refusal has used yet. It counts in a folder without a work too. */
async function describePass($: EngineInterface): Promise<readonly string[]> {
  const { value: reason = null } = await $.state.get({ plugin: 'orchestra', key: 'passOnce' })
  return reason === null ? [] : [statusTexts.holdsPass]
}

/** The other works of this folder, what the work at hand left open, and what an ended one left. */
async function describeWaiting(
  $: EngineInterface,
  scope: Call,
  works: Promise<Gathered<Work>>,
): Promise<readonly string[]> {
  const { roots } = scope.place
  const isPlain = scope.caller === 'person'
  const [held, { items: waiting }] = await Promise.all([readHeld($, scope), works])
  const standing = held.kind === 'found' ? held.value.work : null
  // What an ended work left open has its own file in `waiting/`, and its ledger is written no more.
  const atHand = waiting.find(({ name }) => name === standing)
  const [states, ledger, left] = await Promise.all([
    Promise.all(waiting.filter((work) => work !== atHand).map((work) => readState($, scope, work))),
    atHand === undefined ? null : readLines($, ledgerFolder(workFolder(roots, atHand.name)), asLedgerLine),
    findLeft($, scope),
  ])
  const others = states.map((state) => `- ${describeWork(state, scope)}`)
  // An agent that waits stands in the section of the agents.
  const open = openEntries(ledger?.items ?? []).filter(({ kind }) => !agentKinds.includes(kind))
  const lines = [
    ...others,
    ...open.map((entry) => statusTexts.entry(entry, isPlain)),
    ...left.items.map(isPlain ? statusTexts.plainLeftEntry : statusTexts.leftEntry),
    ...left.faults,
  ]
  return lines.length === 0 ? [] : [statusTexts.waitsHeading, ...lines]
}

/** The notes on orchestra, which wait for nobody here. */
const sayOwnFaults = (count: number): readonly string[] => (count === 0 ? [] : [entryTexts.ownFaults(count, [])])

/** What ended works left, sorted as the closing message does, each work by itself, since each counts its entries anew. */
function sortLeft(items: readonly WaitingEntry[]) {
  const sorted = [...new Set(items.map(({ work }) => work))].map((name) => sortEntries(items.filter(({ work }) => work === name)))
  return {
    waiting: sorted.flatMap(({ waiting }) => waiting),
    letStand: sorted.flatMap(({ letStand }) => letStand),
    ownFaults: sorted.flatMap(({ ownFaults }) => ownFaults),
  }
}

/** What ended works left for this project, or in a line why that is not known. The rest of its section needs no git. */
async function findLeft(
  $: EngineInterface,
  { place }: Scope,
): Promise<{ readonly items: readonly WaitingEntry[]; readonly faults: readonly string[] }> {
  try {
    return { items: (await readLeft($, place)).items, faults: [] }
  } catch (error) {
    const cause = error instanceof StepFailed ? error.cause : error
    const words = cause instanceof Error ? cause.message : String(cause)
    return { items: [], faults: [statusTexts.notFound(healthTexts.partLeft, words.trim().replace(/\s+/g, ' '))] }
  }
}

/**
 * The lines on it for a start: in short what waits, and apart from it what was left as it is, which waits for nobody. Claude
 * gets each entry by `status`.
 */
export async function listLeft(
  $: EngineInterface,
  scope: Scope,
): Promise<{ readonly waits: readonly string[]; readonly letStand: readonly string[] }> {
  const { items, faults } = await findLeft($, scope)
  const { waiting, letStand, ownFaults } = sortLeft(items)
  const lines = [...listLeftEntries(waiting, statusTexts.leftEntry), ...sayOwnFaults(ownFaults.length)]
  return {
    waits: [...lines, ...faults, ...(lines.length === 0 ? [] : [statusTexts.isShort, statusTexts.forPerson])],
    letStand: letStand.map(statusTexts.leftEntry),
  }
}

async function readLeft($: EngineInterface, place: Scope['place']): Promise<Gathered<WaitingEntry>> {
  const { items, unreadable } = await readEntries($, await waitingPlace($, place), asWaitingEntry)
  // The files stand by their names, and of many the first that were found are named.
  const numberOf = ({ id }: WaitingEntry): number => Number(id.slice('L-'.length))
  const sorted = items
    .map(({ value }) => value)
    .sort((one, other) => Date.parse(one.at) - Date.parse(other.at) || numberOf(one) - numberOf(other))
  return { items: sorted, unreadable }
}

async function describePolicies($: EngineInterface, { place, caller }: Call): Promise<readonly string[]> {
  const { items } = await readEntries($, policiesFolder(place.roots), asPolicy)
  const here = caller === 'person' ? place.workspace : null
  return items.length === 0 ? [] : [statusTexts.policiesHeading, ...items.map(({ value }) => statusTexts.policy(value, here))]
}

/**
 * What somebody set in a file and orchestra could not take, beside the answer of an operation. Each sentence is said once
 * in a conversation, and one the answer holds itself, as that of `config` does, counts as said. One whose cause was
 * mended is forgotten, so that it is said again where the same value comes back.
 *
 * An answer that did not go through leaves the look to the next one: its reason may be a file that does not open, for
 * which this would wait once more. So does one that holds the health block, which names the settings itself.
 */
export async function tellRefusedSettings(
  $: EngineInterface,
  call: Call,
  operation: string,
  { text: said, exitCode }: Answer,
): Promise<readonly string[]> {
  if (exitCode !== 0 || [statusTexts.health, statusTexts.short.unsound].some((one) => said.includes(one))) return []
  try {
    const { value: told = [] } = await $.state.get({ plugin: 'orchestra', key: 'toldSettings' })
    const refused = (await readRefused($, call)).map(({ text }) => text)
    if (refused.join('\n') !== told.join('\n')) {
      await $.state.set({ plugin: 'orchestra', key: 'toldSettings' }, refused)
    }
    return refused.filter((text) => !told.includes(text) && !said.includes(text))
  } catch (error) {
    // The operation has run by now, and its answer stands.
    if (call.signal.aborted) throw error
    return [await tellFault($, call, error, call, operation)]
  }
}
