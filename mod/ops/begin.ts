// Finds what waits in the folder and goes on with it. Nothing read before the folder was taken is used after it.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { byHandFile, planFile, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asPlan, asWork, type PlannedSession, readByHand, type Work } from '../core/records.ts'
import type { Call, Gathered, JsonObject, Operation, Outcome, Scope, Section, Unreadable } from '../core/types.ts'
import { recordFile, runs } from '../io/agents.ts'
import { findUnreadable } from '../io/health.ts'
import { isHolder, look, readHeld, settleFolder, takeFolder } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { seeToBranch } from '../io/own-changes.ts'
import { readJson, readText } from '../io/store.ts'
import { sweep } from '../io/sweep.ts'
import {
  describeWork,
  endUnreadable,
  endUnsettled,
  endUntaken,
  endUnwritten,
  nameFile,
  ran,
  readState,
  refuse,
  step,
  type WorkState,
} from '../io/work.ts'
import { maskWords, type Masked } from '../io/words.ts'
import { findShut, findWorks } from '../io/works.ts'
import { statusTexts } from '../text/status.ts'
import { noteByHand, statePage, type Unplanned, workSteps, workTexts } from '../text/work.ts'
import { folderSection } from './folder-section.ts'
import { printSections, tellFault } from './sections.ts'
import { liftStop } from './stop.ts'

/** Which file in `held/` is the folder's, for the recipes. */
export const heldByHand =
  "the folder's file in held/, named by the first 16 digits that printf %s '<workspace of work.json>' | sha256sum prints, on a Mac shasum -a 256, and .json"
/** What a conversation writes into it. */
export const mineByHand =
  'its id as conversation, which the Bash tool holds in CLAUDE_CODE_SESSION_ID, null as title, and the name of the work as work'

export function begin($: EngineInterface): Operation {
  return {
    name: 'begin',
    summary: 'Finds the work that waits in this folder and goes on with it',
    input: {
      type: 'object',
      properties: {
        work: { type: 'string', description: 'The work to go on with, where several wait.' },
        new: { type: 'boolean', description: 'True for a new work.' },
      },
      additionalProperties: false,
    },
    findMisfit: ({ work, new: isNew }) => (work !== undefined && isNew === true ? workTexts.oneOrNew : null),
    callers: ['coordinator'],
    changes: 'outside the work',
    handler: (call) => runBegin($, call),
    byHand: [
      `Find the work whose work.json in the data root names this folder and has no end. ${statePage} says at its top where the data root lies.`,
      `Read ${heldByHand}. It may name another conversation whose session has no end. If its log was written in the last five minutes, or in the last hour while an agent is running, say which one it is and ask before going on, unless the session's stoppedAt is set and no agent is recorded as running.`,
      `Write this conversation into that file: ${mineByHand}. In agents/ set state to stopped for each agent that is recorded as running and runs no more.`,
      'Where the open session in work.json has a branch and this folder is no linked worktree, check that branch out with git switch --no-overwrite-ignore --no-guess <branch>. Where Git refuses, change nothing and tell the person what it said.',
      'Where the person typed /orchestra:start and the open session of work.json has a stoppedAt, set it to null, and name each open entry of the ledger whose trigger is go-on or slot.',
      "Read work.json, plan.json and the last note in the work's folder.",
      'Run the precondition commands of the next session and say what was found.',
      noteByHand,
    ],
  }
}

/** What an answer of `begin` shows. */
interface View {
  /** The works that wait in this folder, or the one that is gone on with. */
  readonly states: readonly WorkState[]
  /** Whether one is gone on with. The answer opens with the sentences on it, so its line would say the same again. */
  readonly goesOn: boolean
  readonly byHand: ByHand | null
  /** Every file that concerns this folder and cannot be read. */
  readonly unreadable: readonly Unreadable[]
}

/** The parts of the answer, in their order. A later session adds a line here for a part of its own. */
function parts($: EngineInterface, view: View): readonly Section[] {
  return [
    { name: 'works', lines: (scope) => Promise.resolve(listWorks(scope, view)) },
    { name: 'helpers', lines: (scope) => listHelpers($, scope, view) },
    { name: 'by hand', lines: () => Promise.resolve(listByHand(view)) },
    folderSection($),
    { name: 'unreadable files', lines: () => Promise.resolve(listUnreadable(view)) },
  ]
}

async function runBegin($: EngineInterface, call: Call): Promise<Outcome> {
  const { work: name, new: isNew = false } = call.input as JsonObject & {
    readonly work?: string
    readonly new?: boolean
  }

  const found = await step(workSteps.findWorks, () => findWorks($, call))
  const { items: waiting, unreadable } = found
  // Whether a work waits behind that file is not known, and a second wait would pass the time a call has. Where the data
  // root cannot be listed nothing is known of any work.
  const shut = unreadable.find(({ path, cause }) => cause === 'slow' || path === call.place.roots.data)
  if (shut !== undefined) return endUnreadable(shut)

  /** The answer where no work is gone on with. */
  const show = async (before: readonly string[]): Promise<ReturnType<typeof ran>> => {
    // Side by side, so that a file that does not come back costs the wait of one.
    const [states, files] = await Promise.all([
      Promise.all(waiting.map((work) => readState($, call, work))),
      findUnreadable($, call, found),
    ])
    const view: View = { states, goesOn: false, byHand: null, unreadable: files }
    return ran([...before, await printSections($, call, 'begin', parts($, view))])
  }
  if (isNew) {
    const settled = await settleFolder($, call, { kind: 'new' })
    if (settled.kind !== 'free') return endUnsettled(settled)
    const swept = await sweepUp($, call)
    // The note says that the other conversation steps back, which it does at `open`.
    return ran([(await show([])).text, ...swept])
  }

  if (name !== undefined) {
    return waiting.some((work) => work.name === name)
      ? goOn($, call, name, found)
      : refuse(whyNotWaiting(call, name, waiting, unreadable))
  }
  // Who works in the folder already is not asked which of its works they mean.
  const standing = await look($, call)
  if (standing.kind === 'holds' && waiting.some((work) => work.name === standing.held.work)) {
    const others = waiting.map((work) => work.name).filter((other) => other !== standing.held.work)
    return goOn($, call, standing.held.work, found, others)
  }
  const newer = await findNewer($, call, unreadable)
  const [first] = waiting
  if (first === undefined && newer !== null) return refuse(newer)
  // A work that a later orchestra wrote waits here too, and so does the one that stands here where its record cannot be
  // read, so beside either one that can be read is not the only one.
  const standingShut = await findStandingShut($, call, unreadable)
  if (first !== undefined && waiting.length === 1 && newer === null && standingShut === null) {
    return goOn($, call, first.name, found)
  }
  const swept = await sweepUp($, call)
  const shown = await show([
    standingShut !== null
      ? statusTexts.workNotKnown(standingShut)
      : first === undefined
        ? workTexts.noneWaits
        : workTexts.severalWait,
  ])
  return { ...ran([shown.text, ...swept]), kind: standingShut === null ? 'ran' : 'failed' }
}

/**
 * Deletes what ended sessions left, and gives the sentences on it. Where that breaks, the sentence on the fault stands in
 * their place, since the folder is taken and the rest of the answer holds.
 */
async function sweepUp($: EngineInterface, call: Call): Promise<readonly string[]> {
  try {
    return await step(workSteps.sweep, () => sweep($, call))
  } catch (error) {
    if (call.signal.aborted) throw error
    return [await tellFault($, call, error, call, 'begin')]
  }
}

/** `others` are the works to name beside this one, where nobody chose it by its name. */
async function goOn(
  $: EngineInterface,
  call: Call,
  name: string,
  found: Gathered<Work>,
  others: readonly string[] = [],
): Promise<Outcome> {
  const folder = workFolder(call.place.roots, name)
  // Looked at first, so that nobody is asked about a folder that is not taken then.
  const plan = await readJson($, planFile(folder), asPlan)
  if (plan.kind === 'unreadable' && plan.file.cause === 'slow') return endUnreadable(plan.file)
  const settled = await settleFolder($, call, { kind: 'named', work: name })
  if (settled.kind !== 'free') return endUnsettled(settled)

  const standing = await look($, call)
  const isHolder = standing.kind === 'holds' && standing.held.work === name
  const taken = endUntaken(await step(workSteps.takeFolder, () => takeFolder($, call, name, settled.note)))
  if (taken !== null) return taken
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'missing') return refuse(workTexts.noWork(name))
  if (work.kind === 'unreadable') return endUnreadable(work.file)
  if (work.value.end !== null) return refuse(workTexts.workEnded(name))

  const [state, files] = await Promise.all([readState($, call, work.value), findUnreadable($, call, found)])
  const byHand = await step(workSteps.readByHand, () => findByHand($, call, byHandFile(folder)))
  // The folder's file names this conversation before the log does, so a call that was cut short left the line out.
  const logged =
    isHolder && state.lastLine?.conversation === call.place.conversation
      ? null
      : await step(workSteps.writeLog, () => logLine($, call, 'wentOn', { operation: 'begin' }))
  // A typed start is the person's word to go on after a stop, and the folder taken here uses it up. So the stop is lifted
  // before the branch can end this call, since the next `begin` no longer counts as typed.
  const lifted = call.isTyped ? await liftStop($, call, folder) : null
  // Before anything is dispatched or written in the project.
  const branch = await step(workSteps.seeToBranch, () => seeToBranch($, call, work.value))
  if (branch.kind === 'stops') {
    // What waited for the lift is named here, and each agent's tree starts at the commit that is checked out.
    const after = lifted === null ? [] : [workTexts.dispatchLater, lifted.text]
    return { kind: 'failed', text: ran([branch.text, ...after]).text }
  }

  const open = findOpenSession(work.value)
  const view: View = { states: [state], goesOn: true, byHand, unreadable: [...files, ...byHand.unreadable] }
  const unlogged = endUnwritten(logged)
  const said = ran([
    open === null
      ? workTexts.goesOnBetween(name, await findNext($, planFile(folder), state))
      : workTexts.goesOnInSession(name, open.name, open.way),
    await printSections($, call, 'begin', parts($, view)),
    others.length === 0 ? null : workTexts.waitToo(name, others),
    byHand.fault,
    lifted?.text ?? null,
    ...branch.said,
    ...(await sweepUp($, call)),
    unlogged?.text ?? null,
  ])
  return unlogged === null && lifted?.kind !== 'failed' ? said : { ...said, kind: 'failed' }
}

/**
 * The planned session that comes next by its name, what is to be written for one where none is planned, or `null` where
 * the plan cannot be read.
 */
async function findNext(
  $: EngineInterface,
  planPath: string,
  { work, next }: WorkState,
): Promise<string | Unplanned | null> {
  if (next !== null) return next.name
  const plan = await readJson($, planPath, asPlan)
  if (plan.kind === 'unreadable') return null
  const known = [...work.sessions, ...(plan.kind === 'found' ? plan.value.sessions : [])]
  const number = Math.max(0, ...known.map(({ name }) => Number(name.slice(`${work.name}-`.length)) || 0)) + 1
  const session = `${work.name}-${String(number)}`
  const entry: PlannedSession = { number, name: session, state: 'planned', specification: null, preconditions: [] }
  const isNew = plan.kind === 'missing'
  return { planPath, isNew, json: JSON.stringify(isNew ? { format: 1, sessions: [entry] } : entry), session }
}

/** The record of the work that stands in the folder where it is among the files that cannot be read, or `null`. */
async function findStandingShut(
  $: EngineInterface,
  call: Call,
  unreadable: readonly Unreadable[],
): Promise<string | null> {
  const held = await readHeld($, call)
  if (held.kind !== 'found') return null
  const file = findShut(call, held.value.work, unreadable)
  return file?.path ?? null
}

function whyNotWaiting(call: Call, name: string, waiting: readonly Work[], unreadable: readonly Unreadable[]): string {
  const file = findShut(call, name, unreadable)
  return file === undefined ? workTexts.notWaiting(waiting.map((work) => work.name)) : nameFile(file)
}

/**
 * The sentence on a work of this folder that a later orchestra wrote, or `null`. Its form is not known, so the
 * field that tells its folder is read for itself.
 */
async function findNewer(
  $: EngineInterface,
  { place }: Call,
  unreadable: readonly Unreadable[],
): Promise<string | null> {
  for (const { path, reason } of unreadable.filter(({ cause }) => cause === 'newer')) {
    const found = await readText($, path)
    if (found.kind !== 'found') continue
    const { workspace } = JSON.parse(found.value.replace(/^\uFEFF/, '')) as JsonObject
    if (workspace === place.workspace) return reason
  }
  return null
}

// What was done by hand

interface ByHand extends Omit<Masked, 'text'> {
  readonly path: string
  readonly lines: readonly string[]
  readonly unreadable: readonly Unreadable[]
}

/**
 * Reads the lines and leaves the file as it is: it is the reminder until the coordinator has entered each. The text is
 * masked as a whole, since a private key runs over several lines.
 */
async function findByHand($: EngineInterface, call: Call, path: string): Promise<ByHand> {
  const found = await readText($, path)
  const { text, isMasked, fault } = await maskWords($, call, found.kind === 'found' ? found.value : '')
  return {
    path,
    lines: readByHand(text),
    unreadable: found.kind === 'unreadable' ? [found.file] : [],
    isMasked,
    fault,
  }
}

// The parts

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
