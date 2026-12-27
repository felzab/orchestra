import type { EngineInterface } from 'claude-code'
import { sortEntries } from '../core/covered.ts'
import { goesIntoGit } from '../core/declared.ts'
import { StepFailed } from '../core/fault.ts'
import { findOpenSession } from '../core/holder.ts'
import { listParts, partsIn } from '../core/likely.ts'
import {
  agentsFolder,
  handbackFile,
  heldFile,
  ledgerFolder,
  logFolder,
  planFile,
  policiesFolder,
  rulingsFile,
  sessionCacheFolder,
  workFile,
  workFolder,
} from '../core/paths.ts'
import { acceptedOf } from '../core/ready.ts'
import {
  asHelper,
  asLedgerLine,
  asLogLine,
  asPlan,
  asPolicy,
  asRuling,
  asWaitingEntry,
  asWork,
  type Helper,
  isOfKind,
  openEntries,
  type LedgerEntry,
  type Plan,
  type PlannedItem,
  type WaitingEntry,
  type Work,
} from '../core/records.ts'
import type { Answer, Call, Gathered, Operation, Outcome, Scope, Section } from '../core/types.ts'
import { longest } from '../events/watch.ts'
import { goesOnByItself } from '../events/week-stop.ts'
import { runs } from '../io/agents.ts'
import { findWaiting, stillOpen, type WaitingPage } from '../io/asked.ts'
import { readRefused, readSettings } from '../io/config.ts'
import { health } from '../io/health.ts'
import { isHolder, readHeld } from '../io/holder.ts'
import { wholeRulings } from '../io/likely.ts'
import { findPagesFolder } from '../io/page-file.ts'
import { reach, readEntries, readJson, readLines } from '../io/store.ts'
import { waitingPlace } from '../io/waiting.ts'
import { readStand, type WeekStand } from '../io/week-held.ts'
import { describeWork, readState } from '../io/work.ts'
import { findBothWorks, findShut } from '../io/works.ts'
import { healthTexts } from '../text/health.ts'
import { namedAtMost } from '../text/end-waiting.ts'
import { handbackTexts, listEntries } from '../text/handback.ts'
import { plainText, statusTexts } from '../text/status.ts'
import { workTexts } from '../text/work.ts'
import { agentKinds, agentsSection, findAgents } from './agents-section.ts'
import { stagesOf } from './begin.ts'
import { branchSection } from './branch-section.ts'
import { changedSection } from './changed-section.ts'
import { sayStand } from './end-simple.ts'
import { endBeside } from './estimate.ts'
import { tableSection } from './plan-show.ts'
import { isShort, printSections, tellFault } from './sections.ts'
import { isUnchecked } from './unchecked.ts'
import { findToDecide, findUndecided, type Unfinished, unlandedSection } from './unlanded-section.ts'

export function status($: EngineInterface): Operation {
  return {
    name: 'status',
    summary: 'Prints where the work stands, and names the file that holds the last closing message in full',
    input: {
      type: 'object',
      properties: { full: { type: 'boolean', description: statusTexts.fullField } },
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: (call) => runStatus($, call),
    byHand: [`${statusTexts.readStateFiles}: work.json, plan.json, held/ and log/.`],
  }
}

/**
 * What `status` prints in full, in this order. The person who typed it reads first what waits for them and what goes on, and no
 * id, commit or folder, and no version, but where one has a fault to tell. A later session adds its section in a file of its own
 * and its line here, and what of it concerns the person in the short version too.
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
    unlandedSection($, allWorks, settings),
    changedSection($, works),
    branchSection($, allWorks),
    // It may hold a hundred lines, so what waits for the person stands before it.
    tableSection($),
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
  if (here.kind === 'closed') {
    return [here.said, ...(here.ended === null ? [] : await findHandback($, here.ended, workFolder(scope.place.roots, here.ended.name)))]
  }
  const { work, title, isThisOne } = here
  const kept = await findHandback($, work, workFolder(scope.place.roots, work.name))
  const open = findOpenSession(work)
  const isStopped = (open?.stoppedAt ?? null) !== null
  // Of the two stops the person's own is said alone, and only the conversation that works here knows how the week stands.
  const week = isThisOne && open !== null && !isStopped ? await readStand($, scope) : null
  const holds = isStopped
    ? statusTexts.stopStands
    : week?.isHeld === true
      ? statusTexts.weekHolds(week.share, week.stop, week.resetsAt, await goesOnByItself($, week))
      : null
  const isPlain = scope.caller === 'person'
  const isAlone = (await works).items.every((one) => one.name === work.name)
  const stand = sayStand($, scope.place, work).catch(() => null)
  const [opening, state, end] = await Promise.all([
    isPlain ? openPlainly($, scope, work, { title, isThisOne, isAlone, holds, naming, stand }) : null,
    readState($, scope, work),
    naming,
  ])
  return [
    ...(opening === null ? [] : [...opening, '']),
    statusTexts.workHeading,
    `- ${describeWork(state, scope)}`,
    statusTexts.worksHere(title, isThisOne),
    ...(isPlain ? [] : [await stand, holds, end].flatMap((one) => (one === null ? [] : [`- ${one}`]))),
    ...kept,
    // In a conversation that lost the folder the rules refuse again.
    ...(isThisOne && (await isUnchecked($, work)) ? [statusTexts.holdsUnchecked] : []),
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
  readonly holds: string | null
  readonly naming: Promise<string | null>
  /** How far a work without a plan is. */
  readonly stand: Promise<string | null>
}

/** What the person who typed the command reads first: how much is done, then what waits for them, and the rest behind it. */
async function openPlainly(
  $: EngineInterface,
  scope: Call,
  work: Work,
  { title, isThisOne, isAlone, holds, naming, stand }: Around,
): Promise<readonly string[]> {
  const [parts, waits, agents, end] = await Promise.all([
    countParts($, scope, work).then(async (counted) => counted ?? (await stand)),
    findForPerson($, scope, work, isThisOne),
    isThisOne ? findJobs($, scope, work.name) : null,
    naming,
  ])
  const { page, questions, steps, findings } = waits
  // How far the work is says so already.
  const isCheckAlone = parts !== null && agents?.isWhole === true && agents.jobs.length > 0 && agents.jobs.every((job) => job === 'check')
  const said = [
    page === null ? parts : null,
    statusTexts.waitsForYou({
      ...{ questions, steps, findings, isWhole: waits.isWhole, isBesidePage: page !== null },
      work: isAlone ? null : work.name,
    }),
    agents === null ? statusTexts.atWorkThere(work.name, title) : isCheckAlone ? null : statusTexts.atWork(agents.jobs, agents.isWhole),
    waits.isWhole && agents?.isWhole !== false ? null : statusTexts.notAllRead,
    holds,
    end,
  ]
  return [...(page === null ? [] : [parts, page]), said.filter((one) => one !== null).join(' ')].filter((one) => one !== null)
}

/** How many parts of the open session are in, by the count its likely end is told with, or `null` where it has none. */
async function countParts($: EngineInterface, { place }: Scope, work: Work): Promise<string | null> {
  const folder = workFolder(place.roots, work.name)
  const session = findOpenSession(work)
  const [plan, helpers, rulings] = await Promise.all([
    readJson($, planFile(folder), asPlan),
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, rulingsFile(folder), asRuling),
  ])
  if (session === null || plan.kind !== 'found') return null
  // Who reads the whole at the end is no part.
  const own = helpers.items.map(({ value }) => value)
  const parts = partsIn({ kind: work.kind, plan: plan.value, session, helpers: own, final: null }, [], wholeRulings(rulings))
  return parts === null || parts.all === 0 ? null : statusTexts.partsIn(parts.all - parts.open, parts.all)
}

/** Where the last closing message of the work lies with nothing left out, also once a later session is open. */
async function findHandback($: EngineInterface, work: Work, folder: string): Promise<readonly string[]> {
  for (const { name } of work.sessions.toReversed()) {
    const path = handbackFile(folder, name)
    const kept = await reach($, path, $.fs.exists(path))
    if (kept.kind === 'found' && kept.value) return [statusTexts.handbackAt(name, path)]
  }
  return []
}

/** The job of each agent of the work that runs, `null` where its record names none, and whether every record was read. */
async function findJobs($: EngineInterface, { place }: Scope, work: string) {
  const { items, unreadable } = await readEntries($, agentsFolder(workFolder(place.roots, work)), asHelper)
  const jobs = await Promise.all(items.map(async ({ value }) => ((await runs($, value)) ? [value.job ?? null] : [])))
  return { jobs: jobs.flat(), isWhole: unreadable.length === 0 }
}

/** What of this work waits for the person, for whoever says it by its number: the page, on lines of its own, and the rest. */
export async function findForPerson($: EngineInterface, { place }: Scope, work: Work, isHere: boolean) {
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
    /** Whether a repair waits for them to allow another round. */
    isRoundAsked: open.some(({ kind, trigger }) => kind === 'dispatch' && trigger === 'rounds'),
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
  readonly plan: Plan | null
  /** Those of the open session or, between two, of the last one. */
  readonly parts: ReturnType<typeof listParts>
  /** Whether a study reported and its report was not accepted, of which the likely end knows nothing. */
  readonly isReportOpen: boolean
  /** How many sessions are planned and have not begun, of which `parts` and the likely end say nothing. */
  readonly later: number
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
  const needs = Promise.all([facts, both]).then(([one, { all }]) => findNeeds($, call, one, all))
  return [
    { name: 'work', lines: async () => [await openShort($, call, await facts)] },
    stagesSection(both),
    { name: 'waiting', lines: async () => sayNeeds(await facts, await needs) },
    { name: 'agents', lines: async () => sayNext(await facts, await needs.catch(() => null), await naming) },
    { name: 'unchecked', lines: async () => sayUnchecked($, await facts) },
    { name: 'health', lines: () => sayFaults(call, health($, works, settings)) },
  ]
}

async function readShort($: EngineInterface, call: Call, works: Promise<Gathered<Work>>): Promise<Short> {
  const [here, { items }] = await Promise.all([findHere($, call, works), works])
  const standing = here.kind === 'open' ? here.work : here.ended
  const others = items.filter(({ name }) => name !== standing?.name)
  if (here.kind === 'closed') return { here, plan: null, parts: null, isReportOpen: false, later: 0, others, agents: null, week: null, isStopped: false }
  const folder = workFolder(call.place.roots, here.work.name)
  const open = findOpenSession(here.work)
  const isStopped = (open?.stoppedAt ?? null) !== null
  const session = open ?? here.work.sessions.at(-1)
  const [plan, helpers, log, rulings, agents, stand] = await Promise.all([
    readJson($, planFile(folder), asPlan).then((read) => (read.kind === 'found' ? read.value : null)),
    readEntries($, agentsFolder(folder), asHelper).then(({ items: records }) => records.map(({ value }) => value)),
    readLines($, logFolder(folder), asLogLine).then(({ items: lines }) => lines),
    readLines($, rulingsFile(folder), asRuling).then(wholeRulings),
    here.isThisOne ? findAgents($, folder) : null,
    here.isThisOne && open !== null && !isStopped ? readStand($, call) : null,
  ])
  const week = stand?.isHeld === true ? { stand, isByItself: stand.share >= stand.stop && (await goesOnByItself($, stand)) } : null
  // A study is done once its report was accepted, and not once it was filed.
  const isUnread = ({ id, paths }: PlannedItem): boolean =>
    !goesIntoGit({ paths }) && helpers.some(({ item, report }) => item === id && report !== null) && acceptedOf(id, { helpers, log }, () => true) === null
  const listed = plan === null || session === undefined ? null : listParts({ kind: here.work.kind, plan, session, helpers, final: null }, rulings)
  const parts = listed?.map((one) => ({ ...one, isOpen: one.isOpen || isUnread(one.item) })) ?? null
  const begun = here.work.sessions.map(({ name }) => name)
  const later = (plan?.sessions ?? []).filter(({ name, state }) => state === 'planned' && !begun.includes(name)).length
  return { here, plan, parts, isReportOpen: listed?.some(({ item }) => isUnread(item)) === true, later, others, agents, week, isStopped }
}

/** What is true now: which parts of the plan are finished and which are not, by their titles. */
async function openShort($: EngineInterface, call: Call, { here, parts, later, others }: Short): Promise<string> {
  const { short } = statusTexts
  const beside = others.length === 0 ? [] : [short.others(others.map(({ name }) => name))]
  if (here.kind === 'closed') return [here.said, ...beside].join(' ')
  const { work } = here
  const [done = [], open = []] = [false, true].map((isOpen) => (parts ?? []).filter((one) => one.isOpen === isOpen).map(({ item }) => item.title))
  const said = [...(done.length === 0 ? [] : [short.finished(done)]), ...(open.length === 0 ? [] : [short.unfinished(open)])]
  const stand = said.length > 0 ? null : await sayStand($, call.place, work).catch(() => null)
  return [
    ...(said.length > 0 ? said : [short.isOpen(work.name)]),
    ...(stand === null ? [] : [stand]),
    ...(later === 0 ? [] : [short.later(later, findOpenSession(work) !== null)]),
    ...beside,
  ].join(' ')
}

/** What waits for the person, a line each. `isOwn` is whether any of it is of the work at hand, and `isWhole` whether all could be read. */
interface Needs {
  readonly lines: readonly string[]
  readonly isOwn: boolean
  readonly isWhole: boolean
  /** Whether ended works left something with Claude, which the full version names. */
  readonly isLeft: boolean
}

async function findNeeds($: EngineInterface, call: Call, facts: Short, all: Gathered<Work>): Promise<Needs> {
  const { short } = statusTexts
  const { here, agents, isStopped, week } = facts
  const { workspace } = call.place
  const work = here.kind === 'open' ? here.work : null
  const { page, own, onceSaid, isRoundAsked, isWhole } = await readForPerson($, call.place, work, here.kind === 'open' && here.isThisOne)
  const ofKind = (isWanted: (kind: string) => boolean) => own.filter(({ kind }) => isWanted(kind))
  const say = (entry: (typeof own)[number]): string => short.of(plainText(entry), entry.work ?? null)
  const found = ofKind((kind) => kind === 'finding')
  const toDecide =
    found.length > namedAtMost
      ? [short.manyToDecide(found.length, found.filter((one) => one.class === 'important').length)]
      : found.map((one) => short.toDecide(plainText(one), one.work ?? null))
  // While the stop stands going on takes up what broke off, and each part is named once.
  const [broken, others, ofThis] = await Promise.all([
    work === null || isStopped ? [] : findBrokenOff($, call, work, facts),
    Promise.all(all.items.filter((one) => one.workspace === workspace && one.name !== work?.name).map((one) => findUndecided($, call, one).catch(() => null))),
    work === null || isStopped ? [] : findUndecided($, call, work).catch(() => null),
  ])
  const isDone = ({ item, isRepair }: Unfinished): boolean => !isRepair && facts.parts?.some((part) => part.item.id === item?.id && !part.isOpen) === true
  const undone = [...[...broken, ...(ofThis ?? [])].filter((one) => !isDone(one)), ...others.flatMap((one) => one ?? [])]
  const titles = [...new Set(undone.flatMap(({ item }) => item?.title ?? []))]
  // One that waits for another agent is as sound as that one.
  const silent = (agents?.running ?? []).flatMap(({ record, quiet, waitsFor }) =>
    quiet !== null && waitsFor !== 'agent' && quiet * 60_000 >= (waitsFor === null ? longest.atWork : longest.waiting) ? [{ title: titleOf(facts.plan, record), quiet }] : [],
  )
  const next = here.kind === 'open' && findOpenSession(here.work) === null ? await readState($, call, here.work) : null
  const ofWork = [
    ...(isRoundAsked ? [short.anotherRound] : []),
    ...(undone.length === 0 ? [] : [short.brokenOff(titles)]),
    ...(silent.length === 0 ? [] : [short.noSign([...new Set(silent.flatMap(({ title }) => title ?? []))], Math.min(...silent.map(({ quiet }) => quiet)))]),
    ...(next === null ? [] : [short.begins(next.next?.builds ?? null)]),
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
        ...(onceSaid.length === 0 || work !== null ? [] : [short.onceSaid(onceSaid.map(plainText))]),
      ]),
    ],
    isOwn: page !== null || ofWork.length > 0 || own.some((entry) => entry.work === undefined),
    isWhole: isWhole && ofThis !== null && !others.includes(null),
    isLeft: onceSaid.length > 0,
  }
}

/** The agents of this work that broke off, whose work nobody took up or gave up and the person can say what becomes of. */
async function findBrokenOff($: EngineInterface, { place }: Scope, work: Work, { agents, plan }: Short): Promise<readonly Unfinished[]> {
  const left = (agents?.ended ?? []).filter(({ successor }) => successor === null)
  if (left.length === 0) return []
  const folder = workFolder(place.roots, work.name)
  const { items: lines } = await readLines($, logFolder(folder), asLogLine)
  const givenUp = lines.flatMap((line) => (isOfKind(line, 'discarded') ? [line.agent] : []))
  return findToDecide($, folder, plan, left.map(({ record }) => record).filter(({ name }) => !givenUp.includes(name)))
}

/** The title of the part of the plan an agent was on, or `null` where the plan names none. */
const titleOf = (plan: Plan | null, { item }: Pick<Helper, 'item'>): string | null => plan?.items?.find(({ id }) => id === item)?.title ?? null

function sayNeeds({ here, others }: Short, { lines, isWhole, isLeft }: Needs): readonly string[] {
  const { short } = statusTexts
  if (lines.length === 0 && isWhole && here.kind === 'closed') return []
  if (lines.length === 0) return [short.needs, isWhole ? short.nothing(here.kind === 'open' && here.isThisOne, others.length === 0 && !isLeft) : short.notAnyKnown]
  return [short.needs, ...lines.map(short.need), ...(isWhole ? [] : [short.notAll])]
}

/** Who works on what, and when it is done, where a time was told. */
function sayNext({ here, plan, isReportOpen, later, agents, week, isStopped }: Short, needs: Needs | null, end: string | null): readonly string[] {
  if (here.kind === 'closed') return []
  const { short } = statusTexts
  const said: string[] = []
  if (agents === null) {
    // After a stop and between two sessions the way on stands with the needs already.
    const isTold = isStopped || findOpenSession(here.work) === null
    said.push(statusTexts.atWorkThere(here.work.name, here.title), ...(isTold ? [] : [short.goOnHere]))
  } else {
    const running = agents.running.map((one) => ({ ...one, title: titleOf(plan, one.record) }))
    for (const title of new Set(running.map((one) => one.title))) {
      said.push(short.works(title, running.filter((one) => one.title === title).map(({ record }) => record.job ?? null)))
    }
    if (!agents.isWhole) said.push(short.notKnownWhoWorks)
    else if (running.length === 0) {
      const isHeld = isStopped || week !== null || findOpenSession(here.work) === null
      said.push(short.nobodyWorks, ...(isHeld || needs === null ? [] : [needs.isOwn ? short.onceDone : short.writeOn]))
    }
  }
  if (week?.isByItself === true && week.stand.resetsAt !== null) said.push(short.weekByItself(week.stand.share, week.stand.stop, week.stand.resetsAt))
  if (end !== null && !isReportOpen && !short.isUnknown(end)) said.push(later === 0 ? end : short.ofSession(end))
  return [short.next, said.join(' ')]
}

/** That the rules refuse nothing. In a conversation that lost the folder they refuse again. */
async function sayUnchecked($: EngineInterface, { here }: Short): Promise<readonly string[]> {
  return here.kind === 'open' && here.isThisOne && (await isUnchecked($, here.work)) ? [statusTexts.short.unchecked] : []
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
  // An agent that waits stands in the section of the agents, and a path that a writer holds waits for nobody.
  const open = openEntries(ledger?.items ?? []).filter(({ kind }) => !agentKinds.includes(kind) && kind !== 'claim')
  const lines = [
    ...others,
    ...open.map((entry) => statusTexts.entry(entry, isPlain)),
    ...left.items.map(isPlain ? statusTexts.plainLeftEntry : statusTexts.leftEntry),
    ...left.faults,
  ]
  return lines.length === 0 ? [] : [statusTexts.waitsHeading, ...lines]
}

/** The entry without the ids that orchestra puts into its words. The line on many findings takes these words as they are. */
const inPlainText = <T extends LedgerEntry>(entry: T): T => ({ ...entry, text: plainText(entry) })

/** The notes on orchestra, which wait for nobody here. */
const sayOwnFaults = (count: number): readonly string[] => (count === 0 ? [] : [handbackTexts.ownFaults(count, [])])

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
  const { waiting, letStand, ownFaults } = sortLeft(items.map(inPlainText))
  const lines = [...listEntries(waiting, statusTexts.leftEntry, { isOver: true }), ...sayOwnFaults(ownFaults.length)]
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
 * An agent is not told, since the person does not read its answers. An answer that did not go through leaves the look to
 * the next one: its reason may be a file that does not open, for which this would wait once more. So does one that holds
 * the health block, which names the settings itself.
 */
export async function tellRefusedSettings(
  $: EngineInterface,
  call: Call,
  operation: string,
  { text: said, exitCode }: Answer,
): Promise<readonly string[]> {
  if (call.caller === 'agent' || exitCode !== 0 || [statusTexts.health, statusTexts.short.unsound].some((one) => said.includes(one))) return []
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
