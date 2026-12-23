// The parts of the answer of `begin`.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { agentsFolder, ledgerFolder, logFolder, noteFile, planFile, reportsFolder, workFile, workFolder } from '../core/paths.ts'
import { findUnjudged } from '../core/due.ts'
import { readFacts } from '../core/order.ts'
import { idleItems, readyItems } from '../core/ready.ts'
import { asHelper, asLogLine, asPlan, asWork, type Helper, type LedgerEntry, type LogLine, type Work } from '../core/records.ts'
import { composeView, type ViewPart } from '../core/start-view.ts'
import type { Call, Scope, Section, Unreadable } from '../core/types.ts'
import { findRunning, readOrders, runs } from '../io/agents.ts'
import { tellWaiting } from '../io/asked.ts'
import { isHolder, readHeld } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { reach, readEntries, readJson, readLines } from '../io/store.ts'
import { unlandedAgents } from '../io/unlanded-agents.ts'
import { describeWork, type WorkState } from '../io/work.ts'
import type { Masked } from '../io/words.ts'
import { commandStrings } from '../text/commands.ts'
import { startViewTexts } from '../text/start-view.ts'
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
    folderSection($, goesOn ? states[0]?.work : undefined),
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
  ])
}

/** In default mode alone each edit of an agent asks the person. */
async function nameMode($: EngineInterface): Promise<readonly string[]> {
  const { value: mode } = await $.state.get({ plugin: 'engine', key: 'mode' })
  return mode === 'default' ? [startViewTexts.defaultMode] : []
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
  const others = waiting.filter(({ holder }) => holder !== 'person')
  const list = (heading: string, items: readonly LedgerEntry[]): ViewPart => ({
    lines: items.length === 0 ? [] : [heading, ...items.map(startViewTexts.entry)],
    count: startViewTexts.entryCount(heading, items.length, ledgerFolder(folder)),
  })
  const persons: ViewPart = { lines: list(startViewTexts.persons, waiting.filter((one) => !others.includes(one))).lines }
  const lastLine: ViewPart = { lines: state.lastLine === null ? [] : [startViewTexts.lastLine(state.lastLine.at)] }

  if (open !== null) {
    const page = await tellWaiting($, call, { work: state.work.name, folder, session: open })
    return composeView([
      { lines: open.stoppedAt === null ? [] : [startViewTexts.stopStands] },
      // The open session of such a work is its plan session: whichever builds makes it another kind.
      { lines: state.work.kind === 'plan' ? [startViewTexts.plans(`${$.plugin.root}/guide/planning.md`)] : [] },
      { lines: [startViewTexts.began(open.start)] },
      lastLine,
      { lines: await listAgents($, call, [state]) },
      persons,
      { lines: page === null ? [] : [page] },
      list(
        startViewTexts.questions,
        others.filter(({ kind }) => kind === 'question'),
      ),
      ...(await planParts($, call, state, entries)),
      { lines: state.next === null ? [] : [workTexts.next(state.next.name)] },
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
    lastLine,
    persons,
    { lines: page === null ? [] : [page] },
    list(startViewTexts.inherited, others),
    { lines: note !== null && hasNote?.kind === 'found' && hasNote.value ? [startViewTexts.note(note)] : [] },
  ])
}

/** What has landed of a session that stopped, what has not, and what goes out next. A damaged plan is named elsewhere. */
async function planParts(
  $: EngineInterface,
  call: Call,
  state: WorkState,
  entries: readonly LedgerEntry[],
): Promise<readonly ViewPart[]> {
  const { work, helpers } = state
  const folder = workFolder(call.place.roots, work.name)
  const path = planFile(folder)
  const read = await readJson($, path, asPlan)
  if (read.kind === 'unreadable') return []
  const plan = read.kind === 'found' ? read.value : null
  const items = plan?.items?.filter(({ dropped }) => dropped === undefined) ?? []
  if (plan === null || items.length === 0) return [{ lines: [startViewTexts.noItem] }]
  const landed = items.filter((item) => item.landed !== undefined)
  const left = items.filter((item) => item.landed === undefined)

  const nextOf = async (agents: readonly Helper[]): Promise<readonly string[]> => {
    const claimed = entries.filter(({ kind }) => kind === 'claim').map(({ text }) => text)
    const reports = reportsFolder(folder)
    const [records, filed, log, running, reported] = await Promise.all([
      readAgents($, call, work),
      readOrders($, folder),
      readLog($, folder),
      findRunning($, work.name, folder),
      reach($, reports, $.fs.list(reports)),
    ])
    const session = findOpenSession(work)
    const names = (all: readonly { readonly name: string }[]): readonly string[] => all.map(({ name }) => name)
    const facts = { helpers: records, running: names(running.agents), filed: reported.kind === 'found' ? names(reported.value) : [], log }
    const unjudged = session === null ? [] : findUnjudged({ session, ...facts })
    const said = unjudged.length === 0 ? [] : [startViewTexts.unjudged(unjudged)]
    if (left.length === 0) return [...said, startViewTexts.allLanded]
    const orders = filed.items.map(({ name, text }) => ({ name, item: readFacts(text, name)?.item ?? null }))
    // Those that wait to go out, as after the person's stop, are for agents that have no record yet.
    const isHeld = (name: string): boolean => entries.some(({ kind, agent }) => kind === 'dispatch' && agent === name)
    const given = new Set([
      // An agent cut off before it changed a file left nothing in Git, and its item waits for its successor.
      ...silentAmong(records, helpers).map(({ item }) => item),
      ...orders.filter(({ name }) => isHeld(name)).map(({ item }) => item),
      ...idleItems(plan, { work, helpers: records, log }),
      ...unjudged.map(({ item }) => item),
    ])
    const ready = readyItems(plan, agents, claimed).find(({ id }) => !given.has(id))
    return [...said, ready === undefined ? startViewTexts.noneReady : startViewTexts.ready(ready)]
  }
  const findNext = async (): Promise<readonly string[]> => {
    const { items: agents } = await unlandedAgents($, call, work.name)
    const session = work.sessions.at(-1)?.name
    const reported = agents.filter((agent) => agent.session === session && !helpers.includes(agent.name))
    return [...(reported.length === 0 ? [] : [startViewTexts.reported(reported)]), ...(await nextOf(agents))]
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
  return [
    // Where not both lists fit, what is still to be done stands whole.
    left.length === 0
      ? { lines: [] }
      : { lines: [startViewTexts.left(left)], count: startViewTexts.leftCount(left.length, path) },
    { lines: [startViewTexts.landed(landed)], count: startViewTexts.landedCount(landed.length, path) },
    { lines: await askGit('unrecorded commits', () => listUnrecorded($, call, work)) },
    { lines: await askGit('next item', findNext) },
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
  records.filter(({ name }) => names.includes(name) && !records.some(({ succeeds }) => succeeds === name))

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
    const [readers, others] = [left.filter(({ item }) => item === open.name), left.filter(({ item }) => item !== open.name)]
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
