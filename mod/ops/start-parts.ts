// The parts of the answer of `begin`.
import type { EngineInterface } from 'claude-code'
import { isLetStand } from '../core/covered.ts'
import { findOpenSession, isTakenUp } from '../core/holder.ts'
import { agentsFolder, ledgerFolder, logFolder, noteFile, planFile, workFile, workFolder } from '../core/paths.ts'
import { findSteps, findWaiting } from '../core/due.ts'
import { asHelper, asLogLine, asPlan, asWork, type Helper, type LedgerEntry, type LogLine, type PlannedItem, type Session, type Work } from '../core/records.ts'
import { partsOf } from '../core/readers.ts'
import { isPlanShows } from '../core/plan-reading.ts'
import { isSimple } from '../core/simple.ts'
import { composeView, type ViewPart } from '../core/start-view.ts'
import type { Call, Scope, Section, Unreadable } from '../core/types.ts'
import { readDue } from '../events/due.ts'
import { runs } from '../io/agents.ts'
import { tellWaiting } from '../io/asked.ts'
import { isHolder, readHeld } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { reach, readEntries, readJson, readLines } from '../io/store.ts'
import { describeWork, type WorkState } from '../io/work.ts'
import type { Masked } from '../io/words.ts'
import { commandStrings } from '../text/commands.ts'
import { dueTexts } from '../text/due.ts'
import { namedAtMost } from '../text/end-waiting.ts'
import { planReadingTexts } from '../text/plan-reading.ts'
import { startViewTexts } from '../text/start-view.ts'
import { statusTexts } from '../text/status.ts'
import { workTexts } from '../text/work.ts'
import { folderSection } from './folder-section.ts'
import { readMade } from './land-direct.ts'
import { tellFault } from './sections.ts'
import { baseParts } from './start-base.ts'
import { leftParts } from './start-left.ts'
import { needParts } from './start-needs.ts'
import { setUpParts } from './start-setup.ts'
import { weekParts } from './start-week.ts'
import { landingsIn, undosIn } from './undo-parts.ts'

/** What an answer of `begin` shows. */
export interface View {
  /** The works that wait in this folder, or the one that is gone on with. */
  readonly states: readonly WorkState[]
  /** The works of this folder that have ended. */
  readonly ended: readonly Work[]
  /** Whether one is gone on with. The answer opens with the sentences on it, so its line would say the same again. */
  readonly goesOn: boolean
  /** Whether a model called and nobody had typed the command, as where a script did. */
  readonly isUntyped: boolean
  readonly byHand: ByHand | null
  /** Every file that concerns this folder and cannot be read. */
  readonly unreadable: readonly Unreadable[]
}

/** What was done by hand. */
export interface ByHand extends Omit<Masked, 'text'> {
  readonly path: string
  readonly lines: readonly string[]
  readonly unreadable: readonly Unreadable[]
}

/** The parts of the answer, in their order. */
export function parts($: EngineInterface, view: View): readonly Section[] {
  const { states, goesOn, isUntyped } = view
  const works: readonly Section[] = goesOn
    ? states.map((state) => ({ name: 'start view', lines: (call) => viewOf($, call, state) }))
    : [
        { name: 'works', lines: (scope) => Promise.resolve(listWorks(scope, view)) },
        { name: 'agents', lines: (scope) => listAgents($, scope, states) },
      ]
  return [
    { name: 'way of the start', lines: () => Promise.resolve(isUntyped ? [startViewTexts.nobodyThere] : []) },
    ...works,
    { name: 'by hand', lines: () => Promise.resolve(listByHand(view)) },
    folderSection($, states.map(({ work }) => work), goesOn),
    { name: 'unreadable files', lines: () => Promise.resolve(listUnreadable(view)) },
    { name: 'permission mode', lines: () => nameMode($) },
  ]
}

/** What stands behind them. A later session fills a file of its own that stands here already. */
export function startParts($: EngineInterface, view: View): readonly Section[] {
  return [
    ...baseParts($, view),
    ...leftParts($, view),
    ...weekParts($, view),
    ...setUpParts($, view),
    ...needParts($, view),
  ]
}

function listWorks(scope: Scope, { states }: View): readonly string[] {
  return states.flatMap((state) => [
    describeWork(state, scope),
    ...(state.next === null ? [] : [workTexts.next(state.next.name)]),
    startViewTexts.filesOf(state.work.name, workFolder(scope.place.roots, state.work.name)),
  ])
}

/** Default mode asks the person about an agent's edits and its commands, and accept-edits mode about its commands. */
async function nameMode($: EngineInterface): Promise<readonly string[]> {
  const { value: mode } = await $.state.get({ plugin: 'engine', key: 'mode' })
  if (mode === 'default') return [startViewTexts.defaultMode]
  return mode === 'acceptEdits' ? [startViewTexts.acceptEditsMode] : []
}

// The start view

/** The view of the work that is gone on with: of the session that stopped, or of the one that comes next. */
async function viewOf($: EngineInterface, call: Call, state: WorkState): Promise<readonly string[]> {
  const folder = workFolder(call.place.roots, state.work.name)
  const [record, { items: entries }] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readOpen($, call, state.work.name),
  ])
  // The stop may have been lifted since the state was read.
  const open = findOpenSession(record.kind === 'found' ? record.value : state.work)
  // The paths that agents hold wait for nobody.
  const waiting = entries.filter(({ kind }) => kind !== 'claim')
  const others = waiting.filter((one) => one.holder !== 'person' && !isLetStand(one))
  const list = (heading: string, items: readonly LedgerEntry[]): ViewPart => ({
    lines: items.length === 0 ? [] : [heading, ...items.map(startViewTexts.entry)],
    count: startViewTexts.entryCount(heading, items.length, ledgerFolder(folder)),
  })
  const theirs = waiting.filter((one) => !others.includes(one))
  const persons: ViewPart = { lines: list(startViewTexts.persons, theirs.filter((one) => !isLetStand(one))).lines }
  const settled = list(statusTexts.letStand, theirs.filter(isLetStand))
  const letStand: ViewPart = settled.lines.length > namedAtMost + 1 && settled.count !== undefined ? { lines: [settled.count] } : settled

  if (open !== null) {
    const page = await tellWaiting($, call, { work: state.work.name, folder, session: open })
    return composeView([
      { lines: open.stoppedAt === null ? [] : [startViewTexts.stopStands] },
      // The open session of such a work is its plan session: whichever builds makes it another kind.
      { lines: state.work.kind === 'plan' ? [startViewTexts.plans(`${$.plugin.root}/guide/planning.md`)] : [] },
      { lines: [startViewTexts.began(open.start)] },
      { lines: await listAgents($, call, [state]) },
      persons,
      { lines: page === null ? [] : [page] },
      list(
        startViewTexts.undecided,
        others.filter((entry) => entry.kind === 'question' || (state.work.kind !== 'review' && isUndecided(entry))),
      ),
      letStand,
      ...(await planParts($, call, state, open)),
    ])
  }

  const { next, work } = state
  const last = work.sessions.at(-1)
  const note = last === undefined ? null : noteFile(folder, last.name)
  const hasNote = note === null ? null : await reach($, note, $.fs.exists(note))
  const page = last === undefined ? null : await tellWaiting($, call, { work: work.name, folder, session: last })
  return composeView([
    ...(next === null
      ? []
      : [
          {
            lines: [
              startViewTexts.planned(
                next.name,
                next.specification === null ? null : `${folder}/${next.specification}`,
                next.builds,
              ),
              ...(next.preconditions.length === 0 ? [] : [workTexts.preconditions]),
              ...next.preconditions.map(workTexts.precondition),
            ],
          },
        ]),
    { lines: state.lastLine === null ? [] : [startViewTexts.lastLine(state.lastLine.at)] },
    persons,
    { lines: page === null ? [] : [page] },
    list(startViewTexts.inherited, others),
    letStand,
    { lines: note !== null && hasNote?.kind === 'found' && hasNote.value ? [startViewTexts.note(note)] : [] },
  ])
}

/** Whether it is a finding of which nobody has said what becomes of it. Those of a review are its result. */
const isUndecided = ({ kind, holder, item }: LedgerEntry): boolean =>
  kind === 'finding' && holder === 'coordinator' && item === undefined

/**
 * What has landed of a session that stopped, what has not, and, as the end of a turn finds it, what is next and what is
 * held. A damaged plan is named elsewhere.
 */
async function planParts(
  $: EngineInterface,
  call: Call,
  { work, helpers }: WorkState,
  open: Session,
): Promise<readonly ViewPart[]> {
  const folder = workFolder(call.place.roots, work.name)
  const path = planFile(folder)
  const read = await readJson($, path, asPlan)
  if (read.kind === 'unreadable') return []
  const plan = read.kind === 'found' ? read.value : null
  const items = plan === null ? [] : partsOf(plan, work.kind)
  // Of a review nothing lands, and a part of it is done once somebody has read it.
  const isReview = work.kind === 'review'
  const agents = isReview ? await readAgents($, call, work) : []
  const isDone = ({ id, landed: commit }: PlannedItem): boolean =>
    isReview ? agents.some(({ item, report }) => item === id && report !== null) : commit !== undefined
  const landed = items.filter(isDone)
  const left = items.filter((item) => !isDone(item))

  const findNext = async (): Promise<readonly string[]> => {
    // Told as it is once the person goes on. The view opens with their stop where it stands.
    const session = { ...open, stoppedAt: null }
    const facts = await readDue($, call, { work: work.name, folder, kind: work.kind, session })
    const { reports, sentBack, reading, waiting } = findSteps({ ...facts, isWeekHeld: false })
    const { entries: held, items: canBegin, others } = findWaiting(facts)
    const reported = (facts.unlanded ?? []).filter((one) => one.session === open.name && !helpers.includes(one.name))
    const starts = [...new Set(held.flatMap(({ agent }) => agent ?? []))].map((name) => ({
      name,
      item: facts.orders.find((order) => order.name === name)?.item ?? null,
    }))
    const said = [
      ...(reported.length === 0 ? [] : [startViewTexts.reported(reported)]),
      ...(reports.length === 0 ? [] : [startViewTexts.unjudged(reports)]),
    ]
    said.push(...sentBack.map(({ item, name }) => dueTexts.sentBack(item, name)))
    if (starts.length > 0) said.push(startViewTexts.held(starts))
    said.push(...others, ...(waiting.length === 0 ? [] : [planReadingTexts.waitsForAnswer(waiting)]))
    // One conversation builds a work without a plan, and nothing asks for one.
    if ((plan?.items ?? []).length === 0) return isSimple(work, plan) ? said : [...said, startViewTexts.noItem]
    // In a plan session that is the step before the approval, and the line on its page says how it goes on.
    if (plan?.items?.every(({ dropped }) => dropped !== undefined) === true) return work.kind === 'plan' ? said : [...said, startViewTexts.allLanded]
    if (items.length === 0 || (isReview && left.length === 0)) return said
    if (left.length === 0) return [...said, startViewTexts.allLanded]
    if (facts.unlanded === null || facts.log === null) return [...said, startViewTexts.nextUnknown]
    // An agent cut off before it changed a file left nothing in Git, and its item waits for its successor.
    const silent = silentAmong(facts.helpers, helpers).map(({ item }) => item)
    const ready = left.find(({ id }) => canBegin.includes(id) && !silent.includes(id))
    if (ready !== undefined) return [...said, startViewTexts.ready(ready)]
    if (isReview) return said
    // Of an item whose report is to be judged or was sent back, that waits for its start or for the person, or whose
    // requirements are being read, the sentence would be untrue.
    const isElse =
      reading !== null ||
      waiting.length + reports.length + sentBack.length + others.length > 0 ||
      facts.entries.some(({ kind }) => kind === 'dispatch' || kind === 'message')
    return isElse ? said : [...said, startViewTexts.noneReady]
  }
  /** What git or a file could not say is left out, and the rest of the view stands. */
  const askGit = async (name: string, ask: () => Promise<readonly string[]>): Promise<readonly string[]> => {
    try {
      return await ask()
    } catch (error) {
      if (call.signal.aborted) throw error
      return [commandStrings.sectionLeftOut(name, await tellFault($, call, error, call, 'begin'))]
    }
  }
  const nextPart = { lines: await askGit('next item', findNext) }
  if (items.length === 0) return [nextPart]
  const lists: readonly ViewPart[] = [
    // Where not both lists fit, what is still to be done stands whole.
    left.length === 0
      ? { lines: [] }
      : { lines: [startViewTexts.left(left)], count: startViewTexts.leftCount(left.length, path) },
    { lines: [startViewTexts.landed(landed)], count: startViewTexts.landedCount(landed.length, path) },
  ]
  return [
    ...(isReview ? [{ lines: left.length === 0 ? [] : [startViewTexts.unread(left)] }] : lists),
    { lines: await askGit('unrecorded commits', () => listUnrecorded($, call, work)) },
    nextPart,
  ]
}

/** The commits on the open session's branch that no line of the log holds, as `land` finds them. */
async function listUnrecorded($: EngineInterface, call: Call, work: Work): Promise<readonly string[]> {
  const { branch = null, beganAt } = findOpenSession(work) ?? {}
  if (branch === null || beganAt === undefined) return []
  const log = await readLog($, workFolder(call.place.roots, work.name))
  const about = { beganAt, branch, landings: landingsIn(log), undos: undosIn(log) }
  const { unrecorded } = await readMade($, call, about)
  return unrecorded.length === 0 ? [] : [startViewTexts.unrecorded(unrecorded)]
}

/** The whole log. A part that cannot be read may hold a landing or a judgement, so then it throws. */
async function readLog($: EngineInterface, folder: string): Promise<readonly LogLine[]> {
  const { items, unreadable } = await readLines($, logFolder(folder), asLogLine)
  const [shut] = unreadable
  if (shut !== undefined) throw new Error(shut.reason)
  return items
}

async function readAgents($: EngineInterface, scope: Scope, work: Work): Promise<readonly Helper[]> {
  const { items } = await readEntries($, agentsFolder(workFolder(scope.place.roots, work.name)), asHelper)
  return items.map(({ value }) => value)
}

/** Those of the agents in `names`, which have not reported, whose work no other one has taken up. */
const silentAmong = (records: readonly Helper[], names: readonly string[]): readonly Helper[] =>
  records.filter((one) => names.includes(one.name) && !isTakenUp(one, records))

/**
 * The agents that have not reported, those that still run by `runs` apart, as after a `/clear` in this process: their
 * tasks are not to be given out again. Of a work that another conversation works on, whose agents this process does not
 * list, none is said to run or not.
 */
async function listAgents(
  $: EngineInterface,
  scope: Scope,
  states: readonly WorkState[],
): Promise<readonly string[]> {
  const held = await readHeld($, scope)
  const lines: string[] = []
  for (const state of states) {
    const { work, helpers } = state
    const silent = helpers.length === 0 ? [] : silentAmong(await readAgents($, scope, work), helpers)
    if (silent.length === 0) continue
    if (held.kind === 'found' && held.value.work === work.name && !isHolder(scope, held.value)) {
      lines.push(workTexts.helpersElsewhere(work.name, silent.map(({ name }) => name)))
      continue
    }
    const atWork: Helper[] = []
    const left: Helper[] = []
    for (const agent of silent) (await runs($, agent) ? atWork : left).push(agent)
    if (atWork.length > 0) lines.push(workTexts.helpersAtWork(work.name, atWork))
    // What the agents of an ended session left is asked about by `leftParts`.
    const open = findOpenSession(work)
    if (open === null) continue
    const readers = left.filter(({ item }) => item === open.name)
    // While the plan is still to be read by one of `plan-show`, that gives the call of a new reader.
    const others = left.filter((one) => one.item !== open.name && !isPlanShows(one))
    if (others.length > 0) lines.push(workTexts.helpers(work.name, others))
    lines.push(...readers.map(({ name }) => workTexts.endCutOff(open.name, name)))
  }
  return lines
}

function listByHand({ byHand }: View): readonly string[] {
  if (byHand === null || byHand.lines.length === 0) return []
  const { path, lines, isMasked } = byHand
  return [workTexts.byHand(path), ...lines.map(workTexts.quote), ...(isMasked ? [workTexts.byHandSecret(path)] : [])]
}

function listUnreadable({ unreadable }: View): readonly string[] {
  if (unreadable.length === 0) return []
  return [
    workTexts.unreadables,
    ...unreadable.map(({ path, line, reason }) => workTexts.unreadableEntry(path, line, reason)),
  ]
}
