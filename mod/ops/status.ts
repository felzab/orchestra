import type { EngineInterface } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { findOpenSession } from '../core/holder.ts'
import {
  agentsFolder,
  heldFile,
  ledgerFolder,
  policiesFolder,
  sessionCacheFolder,
  workFile,
  workFolder,
} from '../core/paths.ts'
import {
  asHelper,
  asLedgerLine,
  asPolicy,
  asWaitingEntry,
  asWork,
  openEntries,
  type WaitingEntry,
  type Work,
} from '../core/records.ts'
import type { Answer, Call, Gathered, Operation, Outcome, Scope, Section } from '../core/types.ts'
import { runs } from '../io/agents.ts'
import { findWaiting, stillOpen, type WaitingPage } from '../io/asked.ts'
import { readRefused, readSettings } from '../io/config.ts'
import { health } from '../io/health.ts'
import { isHolder, readHeld } from '../io/holder.ts'
import { findPagesFolder } from '../io/page-file.ts'
import { readEntries, readJson, readLines } from '../io/store.ts'
import { waitingPlace } from '../io/waiting.ts'
import { readStand } from '../io/week-held.ts'
import { describeWork, readState } from '../io/work.ts'
import { findBothWorks, findShut } from '../io/works.ts'
import { healthTexts } from '../text/health.ts'
import { statusTexts } from '../text/status.ts'
import { workTexts } from '../text/work.ts'
import { agentKinds, agentsSection } from './agents-section.ts'
import { branchSection } from './branch-section.ts'
import { changedSection } from './changed-section.ts'
import { endInOneLine } from './estimate.ts'
import { tableSection } from './plan-show.ts'
import { printSections, tellFault } from './sections.ts'
import { isUnchecked } from './unchecked.ts'
import { unlandedSection } from './unlanded-section.ts'

export function status($: EngineInterface): Operation {
  return {
    name: 'status',
    summary: 'Prints where the work stands',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: (call) => runStatus($, call),
    byHand: [`${statusTexts.readStateFiles}: work.json, plan.json, held/ and log/.`],
  }
}

/**
 * What `status` prints, in this order. The person who typed it reads first what waits for them and what goes on, and no id,
 * commit or folder, and no version, but where one has a fault to tell. A later session adds its section in a file of its own and its line here. */
function sections($: EngineInterface, call: Call): readonly Section[] {
  // Each is read once for all the sections, since the one opens the record of every work there is and the other asks git.
  const both = findBothWorks($, call)
  const works = both.then(({ here }) => here)
  const allWorks = both.then(({ all }) => all)
  const settings = readSettings($, call)
  return [
    { name: 'work', lines: async () => [...(await describeHere($, call, works)), ...(await describePass($))] },
    { name: 'waiting', lines: () => describeWaiting($, call, works) },
    agentsSection($, works, settings),
    // What an ended work left is named too, and so is the branch of an ended session.
    unlandedSection($, allWorks, settings),
    changedSection($, works),
    branchSection($, allWorks),
    // It may hold a hundred lines, so what waits for the person stands before it.
    tableSection($),
    { name: 'stored yeses', lines: () => describePolicies($, call) },
    { name: 'health', lines: () => describeHealth($, call, health($, works, settings)) },
  ]
}

async function runStatus($: EngineInterface, call: Call): Promise<Outcome> {
  return { kind: 'ran', text: await printSections($, call, 'status', sections($, call)) }
}

// A file that cannot be read costs the other sections nothing. The health block names it.

async function describeHere(
  $: EngineInterface,
  scope: Call,
  works: Promise<Gathered<Work>>,
): Promise<readonly string[]> {
  // Begun before the other files are read, so that one that does not come back costs one wait.
  const naming = nameEnd($, scope)
  const held = await readHeld($, scope)
  if (held.kind === 'missing') return [statusTexts.noWork]
  if (held.kind === 'unreadable') return [statusTexts.workNotKnown(heldFile(scope.place))]
  const { work: name, title } = held.value
  const path = workFile(workFolder(scope.place.roots, name))
  const shut = findShut(scope, name, (await works).unreadable)
  if (shut !== undefined) return [statusTexts.workNotKnown(shut.path)]
  const work = await readJson($, path, asWork)
  if (work.kind === 'unreadable') return [statusTexts.workNotKnown(path)]
  // A finished work stands in no folder any more.
  if (work.kind === 'missing' || work.value.end !== null) return [statusTexts.noWork]
  if (work.value.workspace !== scope.place.workspace) return [workTexts.elsewhere(name, work.value.workspace)]
  const isThisOne = isHolder(scope, held.value)
  const open = findOpenSession(work.value)
  const isStopped = (open?.stoppedAt ?? null) !== null
  // Of the two stops the person's own is said alone, and only the conversation that works here knows how the week stands.
  const week = isThisOne && open !== null && !isStopped ? await readStand($, scope) : null
  const holds = isStopped
    ? statusTexts.stopStands
    : week?.isHeld === true
      ? statusTexts.weekHolds(week.share, week.stop, week.resetsAt)
      : null
  const isPlain = scope.caller === 'person'
  const isAlone = (await works).items.every((one) => one.name === name)
  const [opening, state, end] = await Promise.all([
    isPlain ? openPlainly($, scope, work.value, { title, isThisOne, isAlone, holds, naming }) : null,
    readState($, scope, work.value),
    naming,
  ])
  return [
    ...(opening === null ? [] : [...opening, '']),
    statusTexts.workHeading,
    `- ${describeWork(state, scope)}`,
    statusTexts.worksHere(title, isThisOne),
    ...(isPlain ? [] : [holds, end].flatMap((one) => (one === null ? [] : [`- ${one}`]))),
    // In a conversation that lost the folder the rules refuse again.
    ...(isThisOne && (await isUnchecked($, work.value)) ? [statusTexts.holdsUnchecked] : []),
  ]
}

/** When the work is done, or `null` where nothing is to be said of it. A fault in it costs the rest of the section nothing. */
async function nameEnd($: EngineInterface, call: Call): Promise<string | null> {
  try {
    return await endInOneLine($, call)
  } catch (error) {
    // Where Claude Code has given up on the call there is no fault.
    if (!call.signal.aborted) await tellFault($, call, error, call, 'status', false)
    return null
  }
}

/** What a typed `status` opens with needs beside the work. `isAlone` is whether no other work stands in the folder. */
interface Around {
  readonly title: string | null
  readonly isThisOne: boolean
  readonly isAlone: boolean
  readonly holds: string | null
  readonly naming: Promise<string | null>
}

/** What the person who typed the command reads first, with what waits for them before all else. */
async function openPlainly(
  $: EngineInterface,
  scope: Call,
  work: Work,
  { title, isThisOne, isAlone, holds, naming }: Around,
): Promise<readonly string[]> {
  const [waits, agents, end] = await Promise.all([
    findForPerson($, scope, work, isThisOne),
    isThisOne ? findJobs($, scope, work.name) : null,
    naming,
  ])
  const { page, questions, steps } = waits
  const said = [
    statusTexts.waitsForYou({
      ...{ questions, steps, isWhole: waits.isWhole, isBesidePage: page !== null },
      work: isAlone ? null : work.name,
    }),
    agents === null ? statusTexts.atWorkThere(work.name, title) : statusTexts.atWork(agents.jobs, agents.isWhole),
    waits.isWhole && agents?.isWhole !== false ? null : statusTexts.notAllRead,
    holds,
    end,
  ]
  return [...(page === null ? [] : [page]), said.filter((one) => one !== null).join(' ')]
}

/** The job of each agent of the work that runs, `null` where its record names none, and whether every record was read. */
async function findJobs($: EngineInterface, { place }: Scope, work: string) {
  const { items, unreadable } = await readEntries($, agentsFolder(workFolder(place.roots, work)), asHelper)
  const jobs = await Promise.all(items.map(async ({ value }) => ((await runs($, value)) ? [value.job ?? null] : [])))
  return { jobs: jobs.flat(), isWhole: unreadable.length === 0 }
}

/**
 * What of this work and of those that have ended waits for the person: the page, on lines of its own, and how many questions
 * and how much else beside it. `isWhole` is whether all of it could be read; a section below names what could not.
 */
async function findForPerson($: EngineInterface, { place }: Scope, work: Work, isHere: boolean) {
  const folder = workFolder(place.roots, work.name)
  const [ledger, left, asked] = await Promise.all([
    readLines($, ledgerFolder(folder), asLedgerLine),
    readLeft($, place).catch(() => null),
    // The page of a session that has ended waits on. The open session is the newest.
    findWaiting($, folder, work.sessions.toReversed().map(({ name }) => name)),
  ])
  const open = openEntries(ledger.items)
  const pages = await Promise.all(
    asked.items.map(async (one) => ({ page: one, items: await stillOpen($, folder, one, { items: open, unreadable: ledger.unreadable }) })),
  )
  const { page, items: onPage = [] } = pages.find(({ items }) => items.length > 0) ?? {}
  // A later round that was not published leaves the link at an earlier one, and no file says so.
  const file =
    page === undefined || (page.link !== null && page.round === 1) ? null : await findPageFile($, place, work.name, page)
  const own = [...open.filter(({ id }) => !onPage.some(({ entry }) => entry === id)), ...(left?.items ?? [])].filter(
    ({ holder }) => holder === 'person',
  )
  const questions = own.filter(({ kind }) => kind === 'question').length
  const unread = [ledger, left, asked].flatMap((one) => one?.unreadable ?? [])
  return {
    page:
      page === undefined
        ? null
        : statusTexts.pageWaits(onPage.length, page.link, file, {
            isHere,
            isOfEarlier: page.session !== work.sessions.at(-1)?.name,
            isWhole: ledger.unreadable.length === 0,
            // Without an entry orchestra does not know of an answer in the chat.
            mayBeAnswered: onPage.some(({ entry }) => typeof entry !== 'string'),
          }),
    questions,
    steps: own.length - questions,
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
async function describeHealth($: EngineInterface, call: Call, block: Section): Promise<readonly string[]> {
  const lines = await block.lines(call)
  if (call.caller !== 'person') return lines
  const { data, cache } = call.place.roots
  const sound = statusTexts.folders(data, cache)
  const left = lines.filter((line) => !sound.includes(line) && !line.startsWith(statusTexts.versionsAre))
  return left.length === 1 ? [] : left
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
    listLeft($, scope, isPlain),
  ])
  const lines = [
    ...states.map((state) => `- ${describeWork(state, scope)}`),
    // An agent that waits stands in the section of the agents, and a path that a writer holds waits for nobody.
    ...openEntries(ledger?.items ?? [])
      .filter(({ kind }) => !agentKinds.includes(kind) && kind !== 'claim')
      .map((entry) => statusTexts.entry(entry, isPlain)),
    ...left,
  ]
  return lines.length === 0 ? [] : [statusTexts.waitsHeading, ...lines]
}

/** What ended works left for this project, or why that is not known. The rest of its section needs no git. */
export async function listLeft($: EngineInterface, { place }: Scope, isPlain = false): Promise<readonly string[]> {
  try {
    return (await readLeft($, place)).items.map(isPlain ? statusTexts.plainLeftEntry : statusTexts.leftEntry)
  } catch (error) {
    const cause = error instanceof StepFailed ? error.cause : error
    const words = cause instanceof Error ? cause.message : String(cause)
    return [statusTexts.notFound(healthTexts.partLeft, words.trim().replace(/\s+/g, ' '))]
  }
}

async function readLeft($: EngineInterface, place: Scope['place']): Promise<Gathered<WaitingEntry>> {
  const { items, unreadable } = await readEntries($, await waitingPlace($, place), asWaitingEntry)
  return { items: items.map(({ value }) => value), unreadable }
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
  if (call.caller === 'agent' || exitCode !== 0 || said.includes(statusTexts.health)) return []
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
