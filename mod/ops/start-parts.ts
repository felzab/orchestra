// The parts of the answer of `begin`.
import type { EngineInterface } from 'claude-code'
import { findOpenSession, isTakenUp } from '../core/holder.ts'
import { agentsFolder, ledgerFolder, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asWork, type Helper, type LedgerEntry, type Work } from '../core/records.ts'
import { isLetStand } from '../core/left-entries.ts'
import { composeView, type ViewPart } from '../core/start-view.ts'
import type { Call, Scope, Section, Unreadable } from '../core/types.ts'
import { runs } from '../io/agents.ts'
import { tellWaiting } from '../io/asked.ts'
import { isHolder, readHeld } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { readEntries, readJson } from '../io/store.ts'
import { describeWork, type WorkState } from '../io/work.ts'
import type { Masked } from '../io/words.ts'
import { namedAtMost } from '../text/end-waiting.ts'
import { startViewTexts } from '../text/start-view.ts'
import { statusTexts } from '../text/status.ts'
import { workTexts } from '../text/work.ts'
import { folderSection } from './folder-section.ts'
import { baseParts } from './start-base.ts'
import { leftParts } from './start-left.ts'
import { setUpParts } from './start-setup.ts'
import { weekParts } from './start-week.ts'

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

/** What stands behind them. */
export function startParts($: EngineInterface, view: View): readonly Section[] {
  return [
    ...baseParts($, view),
    ...leftParts($, view),
    ...weekParts($, view),
    ...setUpParts($, view),
  ]
}

function listWorks(scope: Scope, { states }: View): readonly string[] {
  return states.flatMap((state) => [
    describeWork(state, scope),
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

/** The view of the work that is gone on with. */
async function viewOf($: EngineInterface, call: Call, state: WorkState): Promise<readonly string[]> {
  const { name } = state.work
  const folder = workFolder(call.place.roots, name)
  const [record, { items: entries }] = await Promise.all([readJson($, workFile(folder), asWork), readOpen($, call, name)])
  // The stop may have been lifted since the state was read.
  const open = findOpenSession(record.kind === 'found' ? record.value : state.work)
  if (open === null) return []
  const others = entries.filter((one) => one.holder !== 'person' && !isLetStand(one))
  const theirs = entries.filter((one) => !others.includes(one))
  const list = (heading: string, items: readonly LedgerEntry[]): ViewPart => ({
    lines: items.length === 0 ? [] : [heading, ...items.map(startViewTexts.entry)],
    count: startViewTexts.entryCount(heading, items.length, ledgerFolder(folder)),
  })
  const persons = list(startViewTexts.persons, theirs.filter((one) => !isLetStand(one)))
  const settled = list(statusTexts.letStand, theirs.filter(isLetStand))
  const letStand: ViewPart = settled.lines.length > namedAtMost + 1 && settled.count !== undefined ? { lines: [settled.count] } : settled
  const starts = [...new Set(entries.flatMap(({ kind, agent }) => (kind === 'dispatch' || kind === 'message' ? (agent ?? []) : [])))]
  const page = await tellWaiting($, call, { work: name, folder, session: open })
  return composeView([
    { lines: open.stoppedAt === null ? [] : [startViewTexts.stopStands] },
    { lines: [startViewTexts.began(open.start)] },
    { lines: await listAgents($, call, [state]) },
    { lines: persons.lines },
    { lines: page === null ? [] : [page] },
    list(startViewTexts.undecided, others.filter(({ kind }) => kind === 'question' || kind === 'finding')),
    letStand,
    { lines: starts.length === 0 ? [] : [startViewTexts.held(starts)] },
  ])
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
    if (left.length > 0) lines.push(workTexts.helpers(work.name, left))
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
