// The parts of the answer of `begin`.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { agentsFolder, ledgerFolder, noteFile, planFile, workFile, workFolder } from '../core/paths.ts'
import { readyItems } from '../core/ready.ts'
import { asHelper, asPlan, asWork, type Helper, type LedgerEntry, type Work } from '../core/records.ts'
import { composeView, type ViewPart } from '../core/start-view.ts'
import type { Call, Scope, Section, Unreadable } from '../core/types.ts'
import { recordFile, runs } from '../io/agents.ts'
import { isHolder, readHeld } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { reach, readJson } from '../io/store.ts'
import { unlandedAgents } from '../io/unlanded-agents.ts'
import { describeWork, type WorkState } from '../io/work.ts'
import type { Masked } from '../io/words.ts'
import { commandStrings } from '../text/commands.ts'
import { startViewTexts } from '../text/start-view.ts'
import { workTexts } from '../text/work.ts'
import { folderSection } from './folder-section.ts'
import { tellFault } from './sections.ts'
import { baseParts } from './start-base.ts'
import { leftParts } from './start-left.ts'
import { needParts } from './start-needs.ts'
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
    folderSection($),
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
    const agents = await listAgents($, call, [state])
    return composeView([
      { lines: open.stoppedAt === null ? [] : [startViewTexts.stopStands] },
      { lines: [startViewTexts.began(open.start)] },
      lastLine,
      { lines: agents, count: workTexts.helperCount(state.helpers.length, agentsFolder(folder)) },
      persons,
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
  return composeView([
    ...(next === null
      ? []
      : [
          {
            lines: [
              startViewTexts.planned(next.name, next.specification === null ? null : `${folder}/${next.specification}`),
              ...(next.preconditions.length === 0 ? [] : [workTexts.preconditions]),
              ...next.preconditions.map(workTexts.precondition),
            ],
          },
        ]),
    lastLine,
    persons,
    list(startViewTexts.inherited, others),
    { lines: note !== null && hasNote?.kind === 'found' && hasNote.value ? [startViewTexts.note(note)] : [] },
  ])
}

/** What has landed of a session that stopped, what has not, and what goes out next. A damaged plan is named elsewhere. */
async function planParts(
  $: EngineInterface,
  call: Call,
  { work, helpers }: WorkState,
  entries: readonly LedgerEntry[],
): Promise<readonly ViewPart[]> {
  const path = planFile(workFolder(call.place.roots, work.name))
  const read = await readJson($, path, asPlan)
  if (read.kind === 'unreadable') return []
  const plan = read.kind === 'found' ? read.value : null
  const items = plan?.items?.filter(({ dropped }) => dropped === undefined) ?? []
  if (plan === null || items.length === 0) return [{ lines: [startViewTexts.noItem] }]
  const landed = items.filter((item) => item.landed !== undefined)
  const left = items.filter((item) => item.landed === undefined)

  const nextOf = (agents: readonly Helper[]): string => {
    if (left.length === 0) return startViewTexts.allLanded
    const claimed = entries.filter(({ kind }) => kind === 'claim').map(({ text }) => text)
    const [ready] = readyItems(plan, agents, claimed)
    return ready === undefined ? startViewTexts.noneReady : startViewTexts.ready(ready)
  }
  const askGit = async (): Promise<readonly string[]> => {
    try {
      const { items: agents } = await unlandedAgents($, call, work.name)
      const reported = agents.filter(({ name }) => !helpers.includes(name))
      return [...(reported.length === 0 ? [] : [startViewTexts.reported(reported)]), nextOf(agents)]
    } catch (error) {
      // Git could not say whose work is left. The rest of the view stands.
      if (call.signal.aborted) throw error
      return [commandStrings.sectionLeftOut('next item', await tellFault($, call, error, call, 'begin'))]
    }
  }
  return [
    // Where not both lists fit, what is still to be done stands whole.
    left.length === 0
      ? { lines: [] }
      : { lines: [startViewTexts.left(left)], count: startViewTexts.leftCount(left.length, path) },
    { lines: [startViewTexts.landed(landed)], count: startViewTexts.landedCount(landed.length, path) },
    { lines: await askGit() },
  ]
}

/**
 * The agents that have not reported, those that still run by `runs` apart, as after a `/clear` in this process: their
 * tasks are not to be given out again. A record that cannot be read counts as not at work. Of a work that another
 * conversation works on, whose agents this process does not list, none is said to run or not.
 */
async function listAgents(
  $: EngineInterface,
  scope: Scope,
  states: readonly WorkState[],
): Promise<readonly string[]> {
  const held = await readHeld($, scope)
  const lines: string[] = []
  for (const { work, helpers } of states) {
    if (helpers.length === 0) continue
    if (held.kind === 'found' && held.value.work === work.name && !isHolder(scope, held.value)) {
      lines.push(workTexts.helpersElsewhere(work.name, helpers))
      continue
    }
    const folder = workFolder(scope.place.roots, work.name)
    const atWork: Named[] = []
    const left: Named[] = []
    for (const name of helpers) {
      const record = await readJson($, recordFile(folder, name), asHelper)
      const isAtWork = record.kind === 'found' && (await runs($, record.value))
      ;(isAtWork ? atWork : left).push(record.kind === 'found' ? record.value : { name })
    }
    if (atWork.length > 0) lines.push(workTexts.helpersAtWork(work.name, atWork))
    if (left.length > 0) lines.push(workTexts.helpers(work.name, left))
  }
  return lines
}

type Named = Pick<Helper, 'name' | 'dispatchedAt'>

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
