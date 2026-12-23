// The parts of the answer of `begin`.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { workFolder } from '../core/paths.ts'
import { asHelper, type Work } from '../core/records.ts'
import type { Scope, Section, Unreadable } from '../core/types.ts'
import { recordFile, runs } from '../io/agents.ts'
import { isHolder, readHeld } from '../io/holder.ts'
import { readJson } from '../io/store.ts'
import { describeWork, type WorkState } from '../io/work.ts'
import type { Masked } from '../io/words.ts'
import { workTexts } from '../text/work.ts'
import { folderSection } from './folder-section.ts'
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
  return [
    { name: 'works', lines: (scope) => Promise.resolve(listWorks(scope, view)) },
    { name: 'helpers', lines: (scope) => listHelpers($, scope, view) },
    { name: 'by hand', lines: () => Promise.resolve(listByHand(view)) },
    folderSection($),
    { name: 'unreadable files', lines: () => Promise.resolve(listUnreadable(view)) },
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

function listWorks(scope: Scope, { states, goesOn }: View): readonly string[] {
  const list = (state: WorkState): readonly string[] => {
    const { next } = state
    const described = goesOn ? [] : [describeWork(state, scope)]
    if (next === null) return described
    const conditions = next.preconditions.map(workTexts.precondition)
    return [
      ...described,
      // The sentence on a work that is gone on with between two sessions has named the next one.
      ...(goesOn && findOpenSession(state.work) === null ? [] : [workTexts.next(next.name)]),
      ...(conditions.length === 0 ? [] : [workTexts.preconditions, ...conditions]),
    ]
  }
  return states.flatMap(list)
}

/**
 * The agents that have not reported, those that still run by `runs` apart, as after a `/clear` in this process: their
 * tasks are not to be given out again. A record that cannot be read counts as not at work. Of a work that another
 * conversation works on, whose agents this process does not list, none is said to run or not.
 */
async function listHelpers($: EngineInterface, scope: Scope, { states }: View): Promise<readonly string[]> {
  const held = await readHeld($, scope)
  const lines: string[] = []
  for (const { work, helpers } of states) {
    if (helpers.length === 0) continue
    if (held.kind === 'found' && held.value.work === work.name && !isHolder(scope, held.value)) {
      lines.push(workTexts.helpersElsewhere(work.name, helpers))
      continue
    }
    const folder = workFolder(scope.place.roots, work.name)
    const atWork: string[] = []
    for (const name of helpers) {
      const record = await readJson($, recordFile(folder, name), asHelper)
      if (record.kind === 'found' && (await runs($, record.value))) atWork.push(name)
    }
    const left = helpers.filter((name) => !atWork.includes(name))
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
