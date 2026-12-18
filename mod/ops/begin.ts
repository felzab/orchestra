// Finds what waits in the folder and goes on with it. Nothing read before the folder was taken is used after it.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { byHandFile, planFile, workFile, workFolder } from '../core/paths.ts'
import { asPlan, asWork, type Precondition, readByHand, type Work } from '../core/records.ts'
import type { Call, JsonObject, Operation, Outcome, Scope, Section, Unreadable, Written } from '../core/types.ts'
import { type Goal, look, readHeld, settleFolder, type Settled, takeFolder } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { changeText, readJson, readText, sweepLeftovers } from '../io/store.ts'
import {
  describeWork,
  endOnNetwork,
  endUnreadable,
  endUnsettled,
  endUntaken,
  endUnwritten,
  isOnNetwork,
  nameFile,
  ran,
  readState,
  refuse,
  step,
  type WorkState,
} from '../io/work.ts'
import { maskWords, type Masked } from '../io/words.ts'
import { findWorks } from '../io/works.ts'
import { findWorkspace } from '../io/workspace.ts'
import { secretStrings } from '../text/secrets.ts'
import { workSteps, workTexts } from '../text/work.ts'
import { printSections } from './sections.ts'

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
      'Find the work whose work.json in the data root names this folder and has no end.',
      "Read the folder's file in held/. It may name another conversation whose session has no end. If its log was written in the last five minutes, or in the last hour while a helper is running, say which one it is and ask before going on.",
      'Write this conversation into that file.',
      "Read work.json, plan.json and the last note in the work's folder.",
      'Run the precondition commands of the next session and say what was found.',
    ],
  }
}

/** What an answer of `begin` shows. */
interface View {
  /** The works that wait in this folder. */
  readonly states: readonly WorkState[]
  /** Those that were copied away from it. */
  readonly away: readonly Work[]
  readonly byHand: ByHand | null
  readonly unreadable: readonly Unreadable[]
}

/** The parts of the answer, in their order. A later session adds a line here for a part of its own. */
function parts($: EngineInterface, view: View): readonly Section[] {
  return [
    { name: 'works', lines: (scope) => listWorks($, scope, view) },
    { name: 'helpers', lines: () => Promise.resolve(listHelpers(view)) },
    { name: 'by hand', lines: () => Promise.resolve(listByHand(view)) },
    { name: 'git', lines: (scope) => listGitRefusal($, scope.place.workspace) },
    { name: 'unreadable files', lines: () => Promise.resolve(listUnreadable(view)) },
  ]
}

async function runBegin($: EngineInterface, call: Call): Promise<Outcome> {
  const { work: name, new: isNew = false } = call.input as JsonObject & {
    readonly work?: string
    readonly new?: boolean
  }
  if (isOnNetwork(call)) return endOnNetwork

  const { items, unreadable } = await step(workSteps.findWorks, () => findWorks($, call))
  // Whether a work waits behind that file is not known, and a second wait would pass the time a call has. Where the data
  // root cannot be listed nothing is known of any work.
  const shut = unreadable.find(({ path, cause }) => cause === 'slow' || path === call.place.roots.data)
  if (shut !== undefined) return endUnreadable(shut)
  const waiting = items.filter(({ workspace }) => workspace === call.place.workspace)
  const away = items.filter(({ workspace }) => workspace !== call.place.workspace)

  /** The answer where no work is gone on with. */
  const show: Show = async (before) => {
    const states = await Promise.all(waiting.map((work) => readState($, call, work)))
    return ran([...before, await printSections($, call, 'begin', parts($, { states, away, byHand: null, unreadable }))])
  }
  if (isNew) {
    const settled = await settleFolder($, call, { kind: 'new' })
    if (settled.kind !== 'free') return endBeside($, call, settled, show)
    await step(workSteps.sweep, () => sweepLeftovers($, call))
    // The note says that the other conversation steps back, which it does at `open`.
    return ran([(await show([])).text, workTexts.newWork])
  }

  if (name !== undefined) {
    return waiting.some((work) => work.name === name)
      ? goOn($, call, name, { away, unreadable }, show)
      : refuse(whyNotWaiting(call, name, items, unreadable))
  }
  const newer = await findNewer($, call, unreadable)
  const [first] = waiting
  if (first === undefined && newer !== null) return refuse(newer)
  // A work that a later orchestra wrote waits here too, so beside it one that can be read is not the only one.
  if (first !== undefined && waiting.length === 1 && newer === null) {
    return goOn($, call, first.name, { away, unreadable }, show)
  }
  await step(workSteps.sweep, () => sweepLeftovers($, call))
  return show([first === undefined ? workTexts.noneWaits : workTexts.severalWait])
}

type Show = (before: readonly (string | null)[]) => Promise<ReturnType<typeof ran>>

async function goOn(
  $: EngineInterface,
  call: Call,
  name: string,
  { away, unreadable }: Pick<View, 'away' | 'unreadable'>,
  show: Show,
): Promise<Outcome> {
  const goal: Goal = { kind: 'named', work: name }
  const folder = workFolder(call.place.roots, name)
  const settled = await settleFolder($, call, goal)
  if (settled.kind !== 'free') return endBeside($, call, settled, show)
  const plan = await readJson($, planFile(folder), asPlan)
  if (plan.kind === 'unreadable' && ['newer', 'slow'].includes(plan.file.cause)) return endUnreadable(plan.file)

  const standing = await look($, call)
  const isHolder = standing.kind === 'holds' && standing.held.work === name
  const taken = endUntaken(await step(workSteps.takeFolder, () => takeFolder($, call, name)))
  if (taken !== null) return taken
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'missing') return refuse(workTexts.noWork(name))
  if (work.kind === 'unreadable') return endUnreadable(work.file)
  if (work.value.end !== null) return refuse(workTexts.workEnded(name))

  // Before the log gets a line of this conversation's, since it says who worked here last.
  const state = await readState($, call, isHolder ? work.value : withoutThis(work.value, call.place.conversation))
  const byHand = await step(workSteps.noteByHand, () => takeInByHand($, call, byHandFile(folder)))
  const logged = isHolder
    ? null
    : await step(workSteps.writeLog, () => logLine($, call, 'wentOn', { operation: 'begin' }))
  await step(workSteps.sweep, () => sweepLeftovers($, call))

  const open = findOpenSession(work.value)
  // The note is on the work that stood in the folder, which need not be this one, so it spares nothing here.
  const view: View = { states: [state], away, byHand, unreadable: [...unreadable, ...byHand.unreadable] }
  const unsaved = [byHand.unsaved, logged, await findUnentered($, call, name)]
    .map(endUnwritten)
    .filter((one) => one !== null)
  const said = ran([
    settled.note,
    open === null
      ? workTexts.goesOnBetween(name, state.next?.name ?? null, planFile(folder))
      : workTexts.goesOnInSession(name, open.name),
    await printSections($, call, 'begin', parts($, view)),
    byHand.isMasked ? secretStrings.notKept : null,
    byHand.fault,
    ...new Set(unsaved.map(({ text }) => text)),
  ])
  return unsaved.length === 0 ? said : { ...said, kind: 'failed' }
}

/**
 * The work as it stood before `takeFolder` entered this conversation, for the sentence on who worked there last. Where no
 * other was there, this one stays.
 */
function withoutThis(work: Work, conversation: string): Work {
  const sessions = work.sessions.map((session) => {
    const others = session.conversations.filter(({ id }) => id !== conversation)
    return others.length === 0 ? session : { ...session, conversations: others }
  })
  return { ...work, sessions }
}

/** The record of the work as held where `takeFolder` could not enter this conversation there, which it does not say. */
async function findUnentered($: EngineInterface, call: Call, name: string): Promise<Written | null> {
  const path = workFile(workFolder(call.place.roots, name))
  const work = await readJson($, path, asWork)
  const open = work.kind === 'found' ? findOpenSession(work.value) : null
  const isEntered = open?.conversations.some(({ id }) => id === call.place.conversation) ?? true
  return isEntered ? null : { kind: 'held', path }
}

/**
 * How a call ends whose folder is not free. One that nobody typed has done its work where it says what waits and which
 * conversation is at it.
 */
async function endBeside(
  $: EngineInterface,
  call: Call,
  settled: Exclude<Settled, { kind: 'free' }>,
  show: Show,
): Promise<Outcome> {
  const held = settled.kind === 'declined' && !call.isTyped ? await readHeld($, call) : null
  return settled.kind === 'declined' && held?.kind === 'found' ? show([settled.refusal.reason]) : endUnsettled(settled)
}

function whyNotWaiting(call: Call, name: string, items: readonly Work[], unreadable: readonly Unreadable[]): string {
  const away = items.find((work) => work.name === name)
  if (away !== undefined) return workTexts.elsewhere(name, away.workspace)
  const file = unreadable.find(({ path }) => path === workFile(workFolder(call.place.roots, name)))
  return file === undefined
    ? workTexts.notWaiting(
        name,
        items.filter(({ workspace }) => workspace === call.place.workspace).map((work) => work.name),
      )
    : nameFile(file)
}

/**
 * The sentence on a work of this folder that a later orchestra wrote, or `null`. Its form is not known, so the two
 * fields that tell its folder are read for themselves.
 */
async function findNewer(
  $: EngineInterface,
  { place }: Call,
  unreadable: readonly Unreadable[],
): Promise<string | null> {
  for (const { path, reason } of unreadable.filter(({ cause }) => cause === 'newer')) {
    const found = await readText($, path)
    if (found.kind !== 'found') continue
    const { workspace, copiedFrom } = JSON.parse(found.value.replace(/^\uFEFF/, '')) as JsonObject
    if (workspace === place.workspace || copiedFrom === place.workspace) return reason
  }
  return null
}

// What was done by hand

interface ByHand extends Omit<Masked, 'text'> {
  readonly path: string
  /** The lines that stand in the log now. */
  readonly noted: readonly string[]
  /** Whether those could be taken out of the file. */
  readonly isTakenOut: boolean
  /** The lines of the same sort that could not be logged. They stay in the file. */
  readonly unlogged: readonly string[]
  /** Those that may word a ruling. They stay in the file. */
  readonly kept: readonly string[]
  readonly unreadable: readonly Unreadable[]
  /** What became of the first write that did not go through, or `null`. */
  readonly unsaved: Written | null
}

/**
 * Whether a line has the form `<time> · <operation> · <what was done> · <evidence>` with an operation that records no
 * ruling. Nothing in another line tells what it words, so the person decides on it.
 */
function isPlain(line: string): boolean {
  const [, operation = '', done] = line.split(' · ')
  return done !== undefined && /^[a-z]+(?:-[a-z]+)*$/.test(operation) && operation !== 'rule'
}

/**
 * Logs each plain line and then takes it out of the file, so that a kill between the two costs a second line in the log
 * and never the only one. A line that came into the file meanwhile stays for the next time.
 *
 * A secret goes before anything is logged or shown, and out of a line that stays in the file as well. The text is masked
 * as a whole, since a private key runs over several lines.
 */
async function takeInByHand($: EngineInterface, call: Call, path: string): Promise<ByHand> {
  const found = await readText($, path)
  const written = found.kind === 'found' ? found.value : ''
  const { text: clean, isMasked, fault } = await maskWords($, call, written)
  const lines = readByHand(clean)
  const noted: string[] = []
  const unlogged: string[] = []
  let unsaved: Written | null = null
  for (const text of lines.filter(isPlain)) {
    const logged = await logLine($, call, 'byHand', { text })
    if (logged?.kind === 'written') noted.push(text)
    else {
      // A work without a session has no log yet, so `logged` is `null` there and nothing went wrong.
      unlogged.push(text)
      unsaved ??= logged
    }
  }
  let isTakenOut = true
  if (noted.length > 0 || isMasked) {
    const isNoted = (line: string): boolean => readByHand(line).some((text) => noted.includes(text))
    const changed = await changeText($, call, path, (old) =>
      old === null
        ? null
        : (old.startsWith(written) ? clean + old.slice(written.length) : old)
            .split('\n')
            .filter((line) => !isNoted(line))
            .join('\n'),
    )
    isTakenOut = changed.kind === 'written'
    if (!isTakenOut) unsaved ??= changed
  }
  return {
    path,
    noted,
    isTakenOut,
    unlogged,
    kept: lines.filter((line) => !isPlain(line)),
    unreadable: found.kind === 'unreadable' ? [found.file] : [],
    unsaved,
    isMasked,
    fault,
  }
}

// The parts

async function listWorks($: EngineInterface, scope: Scope, { states, away }: View): Promise<readonly string[]> {
  const list = async (state: WorkState): Promise<readonly string[]> => {
    const { next } = state
    if (next === null) return [describeWork(state, scope)]
    const check = (one: Precondition): Promise<string> => checkPrecondition($, scope.place.workspace, one)
    const conditions = await Promise.all(next.preconditions.map(check))
    return [describeWork(state, scope), workTexts.next(next.name), ...conditions]
  }
  const listed = await Promise.all(states.map(list))
  return [...listed.flat(), ...away.map(({ name, workspace }) => workTexts.elsewhere(name, workspace))]
}

function listHelpers({ states }: View): readonly string[] {
  return states
    .filter(({ helpers }) => helpers.length > 0)
    .map(({ work, helpers }) => workTexts.helpers(work.name, helpers))
}

function listByHand({ byHand }: View): readonly string[] {
  if (byHand === null) return []
  const { path, noted, isTakenOut, unlogged, kept } = byHand
  const list = (said: (path: string) => string, lines: readonly string[]): readonly string[] =>
    lines.length === 0 ? [] : [said(path), ...lines.map(workTexts.quote)]
  return [
    ...list(isTakenOut ? workTexts.byHandNoted : workTexts.byHandNotTakenOut, noted),
    ...list(workTexts.byHandNotLogged, unlogged),
    ...list(workTexts.byHandForPerson, kept),
  ]
}

async function listGitRefusal($: EngineInterface, folder: string): Promise<readonly string[]> {
  const { gitRefusal } = await findWorkspace($, folder)
  return gitRefusal === null ? [] : [workTexts.gitRefusal(gitRefusal)]
}

function listUnreadable({ states, unreadable }: View): readonly string[] {
  const files = [...unreadable, ...states.flatMap((state) => state.unreadable)]
  if (files.length === 0) return []
  return [
    workTexts.unreadables,
    ...files.map(({ path, line, reason }) => workTexts.unreadableEntry(path, line, reason)),
  ]
}

// The preconditions

/** The longest one command may take. They run side by side, so it is also the longest all of them take. */
const commandLimit = 10_000

async function checkPrecondition($: EngineInterface, workspace: string, given: Precondition): Promise<string> {
  const { text, command, requirement } = given
  if (command === undefined) return workTexts.preconditionOfRequirement(text, requirement ?? '')
  try {
    const { exitCode } = await $.process.run(command, { cwd: workspace, timeoutMs: commandLimit })
    return workTexts.precondition(text, exitCode === 0)
  } catch (error) {
    // Claude Code rejects for these two alone, and only its words tell them apart.
    return String(error).includes('failed to start')
      ? workTexts.preconditionNotStarted(text, command[0] ?? '')
      : workTexts.preconditionTooSlow(text)
  }
}
