import type { EngineInterface } from 'claude-code'
import { messageOf, StepFailed } from '../core/fault.ts'
import { findOpenSession } from '../core/holder.ts'
import { policiesFolder, workFolder } from '../core/paths.ts'
import { asPolicy, asWaitingEntry, openEntries, type LedgerEntry, type WaitingEntry, type Work } from '../core/records.ts'
import { once } from '../core/once.ts'
import { isTooSilent } from '../core/silence.ts'
import { stagesOf } from '../core/stages.ts'
import type { Answer, Call, Gathered, Operation, Outcome, Scope, Section } from '../core/types.ts'
import { findPageFile, findWaiting, stillOpen } from '../io/asked.ts'
import { type AtHand, readAtHand } from '../io/at-hand.ts'
import { readRefused, readSettings, type Settings } from '../io/config.ts'
import { healthBlock, type HealthLine, readHealth } from '../io/health.ts'
import { isHolder } from '../io/holder.ts'
import { readEntries } from '../io/store.ts'
import { waitingPlace } from '../io/waiting.ts'
import { goesOnByItself, readStand } from '../io/week-held.ts'
import { offer } from '../io/week-message.ts'
import { describeWork, readState } from '../io/work.ts'
import { findLost } from '../io/work-record.ts'
import { type WorkFiles, workFiles } from '../io/work-files.ts'
import { findBothWorks, findShut } from '../io/works.ts'
import { healthTexts } from '../text/health.ts'
import { startViewTexts } from '../text/start-view.ts'
import { statusTexts } from '../text/status.ts'
import { workTexts } from '../text/work.ts'
import { agentKinds, agentsSection, findAgents, type WithAgents } from './agents-section.ts'
import { branchSection } from './branch-section.ts'
import { sayStand } from './end-check.ts'
import { atWorkIn, endBeside } from './estimate.ts'
import { attempt, isShort, printSections } from './sections.ts'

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
    printsHealth: true,
    handler: (call) => runStatus($, call),
  }
}

async function runStatus($: EngineInterface, call: Call): Promise<Outcome> {
  const read = readAll($, call)
  const text = await printSections($, call, 'status', sections($, call, read))
  if (!isShort(call)) return { kind: 'ran', text }
  const hasMore = text !== statusTexts.noWork || (await holdsMore($, call, read))
  return { kind: 'ran', text: hasMore ? `${text}\n\n${statusTexts.isShort}` : text }
}

/**
 * What `status` prints, in this order. The person who typed it reads what is true, what waits for them, what comes next and any
 * fault, and with `full` the details behind that. Claude goes on by the details, so it gets them alone.
 */
function sections($: EngineInterface, call: Call, read: Reads): readonly Section[] {
  const opening: readonly Section[] = [
    { name: 'work', lines: async () => [openShort(await read.facts())] },
    stagesSection(read.both),
    { name: 'waiting', lines: async () => sayNeeds(await read.facts(), await read.needs()) },
    { name: 'agents', lines: () => sayNext(read) },
  ]
  const findHealth = async (): Promise<readonly HealthLine[]> => readHealth($, call, { works: read.works, settings: read.settings, files: read.files() })
  if (isShort(call)) return [...opening, { name: 'health', lines: async () => sayFaults(await findHealth()) }]
  const isPerson = call.caller === 'person'
  return [
    ...(isPerson ? opening : []),
    { name: 'work', lines: async () => [...(await describeHere($, call, read)), ...(await describePass($))] },
    ...(isPerson ? [] : [stagesSection(read.both)]),
    { name: 'waiting', lines: () => describeWaiting($, call, read) },
    agentsSection(read.settings, read.atWork),
    // The branch of an ended session is named too.
    branchSection($, read.both.then(({ all }) => all)),
    { name: 'stored yeses', lines: () => describePolicies($, call) },
    // The person reads of a version or a folder only where a line names its fault.
    { name: 'health', lines: async () => healthBlock((await findHealth()).filter(({ kind }) => !isPerson || (kind !== 'version' && kind !== 'folder'))) },
  ]
}

/** Whether the full version has more to say of a folder without a work: what ended works left, a stored yes or a pass. */
async function holdsMore($: EngineInterface, call: Call, read: Reads): Promise<boolean> {
  const [left, ...others] = await Promise.all([read.left(), describePolicies($, call), describePass($)])
  return [left.items, left.faults, ...others].some(({ length }) => length > 0)
}

/** What an answer is made of, each read once for all its sections. A fault in one costs only the sections that need it. */
interface Reads {
  readonly both: ReturnType<typeof findBothWorks>
  readonly works: Promise<Gathered<Work>>
  readonly settings: Promise<Settings>
  /** What lies in the folder of the work that this folder's file names, or `null` where it names none. */
  readonly files: () => Promise<WorkFiles | null>
  readonly here: () => Promise<Here>
  readonly facts: () => Promise<Facts>
  /** The work this conversation holds with its agents, or `null` where it holds none: only it knows whether one runs. */
  readonly atWork: () => Promise<WithAgents | null>
  readonly needs: () => Promise<Needs>
  readonly left: () => Promise<Left>
}

function readAll($: EngineInterface, call: Call): Reads {
  const { roots } = call.place
  // The one opens the record of every work there is, and the other asks git.
  const both = findBothWorks($, call)
  const works = both.then(({ here }) => here)
  const settings = readSettings($, call)
  const found = once(() => readAtHand($, call, 'anyones'))
  const files = once(async () => {
    const one = await found()
    return 'held' in one ? workFiles($, workFolder(roots, one.held.work)) : null
  })
  const here = once(async () => findHere(call, await works, await found(), await files(), await findLost($, call, (await both).all.items)))
  const facts = once(() => readFacts($, call, { works, found, files, here }))
  const atWork = once(async () => {
    const one = await here()
    return one.kind === 'open' && one.isThisOne ? { work: one.work, files: one.files, agents: await findAgents($, one.files) } : null
  })
  const left = once(() => findLeft($, call))
  return { both, works, settings, files, here, facts, atWork, left, needs: once(() => findNeeds($, call, { facts, atWork, left })) }
}

/** What the sections on the work go by. */
interface Facts {
  readonly here: Here
  /** How far the work is and when it is done, each `null` where nothing can be said of it. */
  readonly stand: string | null
  readonly end: string | null
  readonly hold: Hold | null
  /** The other works of the folder. */
  readonly others: readonly Work[]
}

async function readFacts(
  $: EngineInterface,
  call: Call,
  { works, found, files, here: findIt }: Pick<Reads, 'works' | 'files' | 'here'> & { readonly found: () => Promise<AtHand> },
): Promise<Facts> {
  // Begun before the other files are read, so that one that does not come back costs one wait.
  const atWork = Promise.all([found(), files()]).then(([one, ofWork]) => atWorkIn($, call, one, ofWork ?? undefined))
  // A fault in either costs that one alone.
  const stand = atWork.then((at) => (at === null ? null : sayStand($, at.progress))).catch(() => null)
  const end = endBeside($, call, 'status', atWork)
  const [here, { items }] = await Promise.all([findIt(), works])
  const standing = here.kind === 'open' ? here.work : here.ended
  const others = items.filter(({ name }) => name !== standing?.name)
  if (here.kind === 'closed') return { here, stand: null, end: null, hold: null, others }
  const [hold, saidOfStand, saidOfEnd] = await Promise.all([findHold($, call, here), stand, end])
  return { here, stand: saidOfStand, end: saidOfEnd, hold, others }
}

/** What holds back whatever is still to start, and whether it goes on without the person. */
interface Hold {
  readonly text: string
  readonly isByItself: boolean
}

/** Of the two stops the person's own is said alone, and only the conversation that works here knows how the week stands. */
async function findHold($: EngineInterface, call: Call, { work, isThisOne }: OpenHere): Promise<Hold | null> {
  if ((findOpenSession(work)?.stoppedAt ?? null) !== null) return { text: statusTexts.isStopped, isByItself: false }
  const week = isThisOne ? await readStand($, call) : null
  if (week?.isHeld !== true) return null
  const { share, stop, resetsAt } = week
  if (share < stop) return { text: statusTexts.weekAnew, isByItself: false }
  const isByItself = await goesOnByItself($, week)
  const text = statusTexts.weekHolds(share, stop, resetsAt, isByItself)
  return { text: share < 100 ? await offer($, call, text) : text, isByItself }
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

async function describeHere($: EngineInterface, call: Call, read: Reads): Promise<readonly string[]> {
  const isPerson = call.caller === 'person'
  const here = await read.here()
  // The person has read above what is said in its place.
  if (here.kind === 'closed') return isPerson ? [] : [here.said]
  const { work, files, title, isThisOne } = here
  // Side by side, so that a file that does not come back costs one wait.
  const [state, { stand, end, hold }] = await Promise.all([readState($, call, work, files), read.facts()])
  const lines = [describeWork(state, call), ...(isPerson ? [] : [statusTexts.worksHere(title, isThisOne), stand, hold?.text ?? null, end])]
  return [statusTexts.workHeading, ...lines.flatMap((line) => (line === null ? [] : [`- ${line}`]))]
}

/** The work of this folder, or what is said in its place. `ended` is the folder's last work where that is over. */
type Here =
  | { readonly kind: 'closed'; readonly said: string; readonly ended: Work | null }
  | { readonly kind: 'open'; readonly work: Work; readonly files: WorkFiles; readonly title: string | null; readonly isThisOne: boolean }

type OpenHere = Extract<Here, { readonly kind: 'open' }>

/** `lost` are the works whose folder is gone and may be this one. */
function findHere(call: Call, works: Gathered<Work>, found: AtHand, files: WorkFiles | null, lost: readonly Work[]): Here {
  const closed = (said: string, ended: Work | null = null): Here => ({ kind: 'closed', said, ended })
  // The health block names the file to the person.
  const notKnown = (path: string): Here => closed(call.caller === 'person' ? statusTexts.notKnown : statusTexts.workNotKnown(path))
  if (found.kind === 'unreadable') return notKnown(found.file.path)
  const none = lost.map(({ name, workspace }) => workTexts.folderGone(name, workspace)).join('\n') || statusTexts.noWork
  if (!('held' in found) || files === null) return closed(none)
  const { held } = found
  const shut = findShut(call, held.work, works.unreadable)
  if (shut !== undefined) return notKnown(shut.path)
  if (found.kind === 'missing') return closed(none)
  const { work } = found
  // A finished work stands in no folder any more.
  if (work.end !== null) {
    const goesOn = stagesOf([work], call.place.workspace).length > 0
    return closed((goesOn ? statusTexts.stageEnded : statusTexts.workEnded)(held.work, work.end.at), work)
  }
  if (found.kind === 'moved') return closed(lost.some(({ name }) => name === held.work) ? none : workTexts.elsewhere(held.work, work.workspace))
  return { kind: 'open', work, files, title: held.title, isThisOne: isHolder(call, held) }
}

/**
 * What of this work and of those that have ended waits for the person: the page, on lines of its own, and in `own` each other
 * entry. `isWhole` is whether all of it could be read. `here` is `null` where no work is open.
 */
async function readForPerson($: EngineInterface, place: Scope['place'], here: OpenHere | null, left: Left) {
  const none = { items: [], unreadable: [] }
  const [ledger, asked] = await Promise.all([
    here === null ? none : here.files.ledger(),
    // The page of a session that has ended waits on. The open session is the newest.
    here === null ? none : findWaiting(here.files, here.work.sessions.toReversed().map(({ name }) => name)),
  ])
  const open = openEntries(ledger.items)
  const pages = await Promise.all(
    asked.items.map(async (one) => ({ page: one, items: here === null ? [] : await stillOpen($, here.files.folder, one, { items: open, unreadable: ledger.unreadable }) })),
  )
  const { page, items: onPage = [] } = pages.find(({ items }) => items.length > 0) ?? {}
  // A later round that was not published leaves the link at an earlier one, and no file says so.
  const file =
    page === undefined || here === null || (page.link !== null && page.round === 1) ? null : await findPageFile($, place, here.work.name, page)
  const isTheirs = ({ holder }: LedgerEntry): boolean => holder === 'person'
  const own: readonly (LedgerEntry & { readonly work?: string })[] = [
    ...open.filter(({ id }) => !onPage.some(({ entry }) => entry === id)).filter(isTheirs),
    ...left.items.filter(isTheirs),
  ]
  const unread = [ledger, left, asked].flatMap(({ unreadable }) => unreadable)
  return {
    page:
      page === undefined
        ? null
        : statusTexts.pageWaits(onPage.length, page.link, file, {
            isHere: here?.isThisOne === true,
            isOfEarlier: page.session !== here?.work.sessions.at(-1)?.name,
            isWhole: ledger.unreadable.length === 0,
            // Without an entry orchestra does not know of an answer in the chat.
            mayBeAnswered: onPage.some(({ entry }) => typeof entry !== 'string'),
          }),
    own,
    /** What ended works left with Claude, who does nothing about it before the person says so. */
    onceSaid: left.items.filter(({ holder }) => holder === 'coordinator'),
    isWhole: left.faults.length === 0 && unread.length === 0,
  }
}

// What the person reads first

/** What is true now: how far the work is. */
function openShort({ here, stand, others }: Facts): string {
  const beside = others.length === 0 ? [] : [statusTexts.others(others.map(({ name }) => name))]
  if (here.kind === 'closed') return [here.said, ...beside].join(' ')
  return [statusTexts.isOpen(here.work.name), ...(stand === null ? [] : [stand]), ...beside].join(' ')
}

/** What waits for the person, a line each. `isOwn` is whether any of it is of the work at hand, and `isWhole` whether all could be read. */
interface Needs {
  readonly lines: readonly string[]
  readonly isOwn: boolean
  readonly isWhole: boolean
  /** Whether ended works left something with Claude, which the full version names. */
  readonly isLeft: boolean
}

async function findNeeds($: EngineInterface, { place }: Call, { facts, atWork, left }: Pick<Reads, 'facts' | 'atWork' | 'left'>): Promise<Needs> {
  const [{ here, hold }, at] = await Promise.all([facts(), atWork()])
  const { page, own, onceSaid, isWhole } = await readForPerson($, place, here.kind === 'open' ? here : null, await left())
  const say = (entry: (typeof own)[number]): string => statusTexts.of(entry.text, entry.work ?? null)
  const silent = (at?.agents.running ?? []).flatMap(({ quiet, waitsFor }) => (quiet !== null && isTooSilent(quiet * 60_000, waitsFor) ? [quiet] : []))
  const ofWork = [...(silent.length === 0 ? [] : [statusTexts.noSign(Math.min(...silent))]), ...(hold === null || hold.isByItself ? [] : [hold.text])]
  return {
    lines: [
      ...new Set([
        ...(page === null ? [] : [page]),
        ...own.filter(({ kind }) => kind === 'question').map(say),
        ...own.filter(({ kind }) => kind !== 'question').map(say),
        ...ofWork,
        // Beside a work it would ask for a yes that this very work may come from.
        ...(onceSaid.length === 0 || here.kind === 'open' ? [] : [statusTexts.onceSaid(onceSaid.map(({ text }) => text))]),
      ]),
    ],
    isOwn: page !== null || ofWork.length > 0 || own.some((entry) => entry.work === undefined),
    isWhole,
    isLeft: onceSaid.length > 0,
  }
}

function sayNeeds({ here, others }: Facts, { lines, isWhole, isLeft }: Needs): readonly string[] {
  if (lines.length === 0 && isWhole && here.kind === 'closed') return []
  if (lines.length === 0) {
    return [statusTexts.needs, isWhole ? statusTexts.nothing(here.kind === 'open' && here.isThisOne, others.length === 0 && !isLeft) : statusTexts.notAnyKnown]
  }
  return [statusTexts.needs, ...lines.map(statusTexts.need), ...(isWhole ? [] : [statusTexts.notAll])]
}

/** Who is at work, and when it is done, where a time was told. */
async function sayNext(read: Reads): Promise<readonly string[]> {
  const [{ here, stand, end, hold }, at, needs] = await Promise.all([read.facts(), read.atWork(), read.needs().catch(() => null)])
  if (here.kind === 'closed') return []
  const said: string[] = []
  if (at === null) {
    // After a stop the way on stands with the needs already.
    said.push(statusTexts.atWorkThere(here.work.name, here.title), ...(hold === null ? [statusTexts.goOnHere] : []))
  } else {
    const { running, isWhole } = at.agents
    // How far the work is says so already, but where nothing else comes next.
    if (running.length > 0 && (stand === null || end === null)) said.push(statusTexts.atWork(running.length))
    if (!isWhole) said.push(statusTexts.notKnownWhoWorks)
    else if (running.length === 0) said.push(statusTexts.nobodyWorks, ...(hold !== null || needs === null ? [] : [needs.isOwn ? statusTexts.onceDone : statusTexts.writeOn]))
  }
  if (hold?.isByItself === true) said.push(hold.text)
  if (end !== null) said.push(end)
  return [statusTexts.next, said.join(' ')]
}

/** That orchestra had a fault, and that something of its own cannot be used, a sentence each. What is only set stands in the full version. */
function sayFaults(lines: readonly HealthLine[]): readonly string[] {
  const has = (one: HealthLine['kind']): boolean => lines.some(({ kind }) => kind === one)
  return [...(has('fault') ? [statusTexts.ownFault] : []), ...(has('unusable') ? [statusTexts.unsound] : [])]
}

// The details

/** The line on a pass that no refusal has used yet. It counts in a folder without a work too. */
async function describePass($: EngineInterface): Promise<readonly string[]> {
  const { value: reason = null } = await $.state.get({ plugin: 'orchestra', key: 'passOnce' })
  return reason === null ? [] : [statusTexts.holdsPass]
}

/** The other works of this folder, what the work at hand left open, and what an ended one left. What waits for the person they have read above. */
async function describeWaiting($: EngineInterface, call: Call, read: Reads): Promise<readonly string[]> {
  const isPerson = call.caller === 'person'
  const { here, others } = await read.facts()
  const [states, ledger, left] = await Promise.all([
    Promise.all(others.map((work) => readState($, call, work))),
    // What an ended work left open has its own file in `waiting/`, and its ledger is written no more.
    here.kind === 'open' ? here.files.ledger() : null,
    read.left(),
  ])
  const isToTell = ({ holder }: LedgerEntry): boolean => !isPerson || holder !== 'person'
  // An agent that waits stands in the section of the agents.
  const open = openEntries(ledger?.items ?? []).filter((entry) => !agentKinds.includes(entry.kind) && isToTell(entry))
  const lines = [
    ...states.map((state) => `- ${describeWork(state, call)}`),
    ...open.map((entry) => statusTexts.entry(entry, isPerson)),
    ...left.items.filter(isToTell).map(isPerson ? statusTexts.plainLeftEntry : statusTexts.leftEntry),
    ...left.faults,
  ]
  return lines.length === 0 ? [] : [statusTexts.waitsHeading, ...lines]
}

/** What ended works left for this project. `faults` holds in a line why that is not known. */
interface Left extends Gathered<WaitingEntry> {
  readonly faults: readonly string[]
}

/** Where git does not say which project this is, the rest of the section stands. */
async function findLeft($: EngineInterface, { place }: Scope): Promise<Left> {
  try {
    return { ...(await readLeft($, place)), faults: [] }
  } catch (error) {
    const cause = error instanceof StepFailed ? error.cause : error
    return { items: [], unreadable: [], faults: [statusTexts.notFound(healthTexts.partLeft, messageOf(cause).trim().replace(/\s+/g, ' '))] }
  }
}

/** The lines on it for a start, or none where nothing waits. Claude gets each entry by `status`. */
export async function listLeft($: EngineInterface, scope: Scope): Promise<readonly string[]> {
  const { items, faults } = await findLeft($, scope)
  const lines = [...items.map(statusTexts.leftEntry), ...faults]
  if (lines.length === 0) return []
  return [startViewTexts.leftWaits, ...lines, ...(items.length === 0 ? [] : [statusTexts.isShort, statusTexts.forPerson])]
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
 * which this would wait once more. So does an operation that prints the health block, which names the settings itself.
 */
export async function tellRefusedSettings(
  $: EngineInterface,
  call: Call,
  { name, printsHealth = false }: Operation,
  { text: said, exitCode }: Answer,
): Promise<readonly string[]> {
  if (exitCode !== 0 || printsHealth) return []
  // The operation has run by now, and its answer stands.
  const news = await attempt($, call, name, null, async () => {
    const { value: told = [] } = await $.state.get({ plugin: 'orchestra', key: 'toldSettings' })
    const refused = (await readRefused($, call)).map(({ text }) => text)
    if (refused.join('\n') !== told.join('\n')) {
      await $.state.set({ plugin: 'orchestra', key: 'toldSettings' }, refused)
    }
    return refused.filter((text) => !told.includes(text) && !said.includes(text))
  })
  return news.isDone ? news.value : [news.fault]
}
