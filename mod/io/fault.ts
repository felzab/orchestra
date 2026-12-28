// Orchestra's own failure never stops the person, Claude or an agent.
//
// Each handler runs through `guard`, which alone sees the error's stack, and each registration in mod/index.ts carries a
// `.catch` that calls `afterFault` and lets the action go on by `next(e)`. There alone a second `next(e)` runs nothing
// twice, and a handler that ran out of its time comes there without having thrown. Where what lies beneath failed, the
// failure is Claude Code's own: it is recorded nowhere, and nothing beneath runs again.
import type { EngineInterface, HookFailure } from 'claude-code'
import { describeFault, isDiskFull, refusedCallIn, StepFailed } from '../core/fault.ts'
import type { FaultPlace, FaultReport } from '../core/fault.ts'
import { checkType } from '../core/model.ts'
import { issueFile } from '../core/paths.ts'
import { asIssue } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Roots, Scope } from '../core/types.ts'
import { faultTexts } from '../text/faults.ts'
import { issueTexts } from '../text/issue.ts'
import { findStarted } from './agents.ts'
import { readFaultReports } from './config.ts'
import { logLine } from './log.ts'
import { describeLook, describeUpdate } from './newer-release.ts'
import { changeJson, findRoots } from './store.ts'

/**
 * A failure of what lies beneath a hook, Claude Code's own and never orchestra's: what `next` rejected with, as `cause`.
 * `guard` throws it on unrecorded, and the `.catch`, finding `next` called, leaves Claude Code's outcome as it came.
 */
export class FailedBeneath extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause })
  }
}

export interface Told {
  /** The sentence on the fault. The answer of an operation holds it each time. */
  readonly text: string
  /** Whether this conversation hears of this fault for the first time. It is false where nothing was a fault. */
  readonly isFirst: boolean
  /**
   * The line that says what broke and how the person gets the finished report, where they let orchestra offer it: until they
   * have read it, and once in a conversation. It stands in the sentence's place.
   */
  readonly offer?: string | null
}

/** The scope a handler last had, for a fault that comes up before or after one has it. */
let lastScope: Scope | null = null
/** What `guard` said of each throw, for the `.catch`, which is handed the error's message and no error. */
const toldOf = new Map<string, string>()
let isUnsavedTold = false
/**
 * How many faults are being recorded, and which of them were told meanwhile. The state can answer several handlers that
 * run at once as it stood before the first of them.
 */
let underWay = 0
const toldMeanwhile = new Set<string>()
let isOfferTaken = false
/** The system's name and release, once they were read. They stay as they are while Claude Code runs. */
let systemRead: string | null = null

/**
 * Records one fault. `scope` is `null` where the fault came up before the folder was known. It writes with a signal of
 * its own, since the handler's may be aborted by now. It never throws.
 */
export async function recordFault(
  $: EngineInterface,
  scope: Scope | null,
  error: unknown,
  place: FaultPlace,
): Promise<Told> {
  const refused = refusedCallIn(error)
  if (refused !== null) {
    await orNull(() => keepRefused($, refused))
    return { text: faultTexts.refused(refused), isFirst: false }
  }
  underWay += 1
  try {
    // Told once in a conversation, as a fault is.
    if (isDiskFull(error)) return { text: faultTexts.full(null), isFirst: await isNews($, 'ENOSPC') }
    const known = scope ?? (await recallScope($))
    const own = scopeOf(known, known?.place.roots ?? (await findRoots($)))
    const asked = { agentType: await readAgentType($, place.agentId), permissionMode: await readMode($) }
    const report = await describeFault(error, place, asked, await readVersions($))
    const saved = await orNull(() => saveIssue($, own, report))
    const { signature, versions, where, what } = report
    // Neither waits on the other, so that one of them holds the fault where the other cannot be written.
    if (known) await orNull(() => logLine($, own, 'fault', { signature, versions, where, what }))
    if (saved === null) return unsaved(place)
    const text = faultTexts.recorded(place.operation, signature, place.isAnswered)
    const isFirst = await isNews($, signature)
    // An answer names the way to the report itself.
    const mayOffer = isFirst && !saved.isShown && place.isAnswered !== true
    return { text, isFirst, offer: mayOffer ? await orNull(() => offerReport($, own, place, signature)) : null }
  } catch {
    return unsaved(place)
  } finally {
    underWay -= 1
    if (underWay === 0) {
      toldMeanwhile.clear()
      isOfferTaken = false
    }
  }
}

/**
 * Runs a handler, which hands its scope to `know` as soon as it has one. Where the handler throws, the fault is recorded,
 * the person is shown its sentence the first time, and the error is thrown on to the registration's `.catch`. `signal`
 * is the handler's own (`next.signal`), which tells that Claude Code has given up on it, also before it has a scope.
 */
export async function guard<T>(
  $: EngineInterface,
  place: FaultPlace,
  signal: AbortSignal,
  run: (know: (scope: Scope) => void) => Promise<T>,
): Promise<T> {
  const known: { scope: Scope | null } = { scope: null }
  try {
    return await run((scope) => {
      known.scope = scope
      lastScope = scope
    })
  } catch (error) {
    if (error instanceof FailedBeneath) throw error
    // Where Claude Code has given up on the handler, its calls reject for that alone.
    const isStopped = signal.aborted
    const told = isStopped
      ? { text: faultTexts.stopped, isFirst: false }
      : await recordFault($, known.scope, error, place)
    // A `.catch` of `tool.call` on one of Claude Code's own tools, as `Agent`, is handed `String(error)`, such as
    // `Error: planted`, where every other is handed the message.
    for (const message of [error instanceof Error ? error.message : String(error), String(error)]) {
      toldOf.set(keyOfThrow(place, message), told.text)
    }
    showFault($, place, told)
    throw error
  }
}

/** Where a step runs, for the fault it may be. */
export interface StepAt extends Partial<Omit<FaultPlace, 'event'>> {
  readonly event: string
  /** That of the handler or the call. */
  readonly signal: AbortSignal
  /** Left out where the step runs before the folder is known. */
  readonly scope?: Scope
}

/**
 * What a step gives, or `null` where it breaks. That is one fault, recorded and shown once, and what comes behind the step
 * goes on. `step` names it in the fault's record, and is `null` where the place says enough.
 */
export async function orFault<T>(
  $: EngineInterface,
  { event, operation = null, tool = null, agentId = null, signal, scope }: StepAt,
  step: string | null,
  run: () => Promise<T>,
): Promise<T | null> {
  try {
    return await run()
  } catch (error) {
    // Claude Code has given up on the handler, and its calls reject for that alone.
    if (signal.aborted) throw error
    const place = { event, operation, tool, agentId }
    showFault($, place, await recordFault($, scope ?? null, step === null ? error : new StepFailed(step, error), place))
    return null
  }
}

/**
 * For a `.catch`: gives the sentence on the fault. One that `guard` did not see is recorded and shown here, above all a
 * handler that ran out of its time.
 */
export async function afterFault($: EngineInterface, place: FaultPlace, failure: HookFailure): Promise<string> {
  const { kind, message = '' } = failure
  const seen = kind === 'throw' ? toldOf.get(keyOfThrow(place, message)) : undefined
  if (seen !== undefined) return seen
  // The message of a handler out of time is that of the last call it waited for, which need not be at fault.
  const error = kind === 'timeout' ? { name: 'TimeoutError', message: '' } : { name: 'HookFailure', message }
  const told = await recordFault($, null, error, place)
  showFault($, place, told)
  return told.text
}

const keyOfThrow = (place: FaultPlace, message: string): string =>
  JSON.stringify([place.event, place.agentId, place.operation, message])

/**
 * A dim line of the conversation, which stays there, where a toast goes after some seconds and a notification reaches a
 * terminal alone. What need not be said again, or is said by the answer, goes to the debug log. It is one line, since each
 * stands by itself in the desktop app and a terminal draws a line break within one as an unknown sign.
 */
export function showFault($: EngineInterface, { isAnswered = false }: FaultPlace, { text, isFirst, offer }: Told): void {
  $.ui.log(offer ?? text, { to: isFirst && !isAnswered ? 'transcript' : 'debug' })
}

/**
 * The line that offers the report, or `null` where they want to be told of a fault alone, or where this conversation had one
 * already: a release that breaks one call can bring a fault from each event. One taken up again counts as a new one, since
 * Claude Code keeps none of its state.
 */
async function offerReport(
  $: EngineInterface,
  scope: Scope,
  { operation }: FaultPlace,
  signature: string,
): Promise<string | null> {
  if ((await readFaultReports($, scope)) === 'never') return null
  const { value: isOffered = false } = await $.state.get({ plugin: 'orchestra', key: 'reportShown' })
  if (isOffered || isOfferTaken) return null
  isOfferTaken = true
  await $.state.set({ plugin: 'orchestra', key: 'reportShown' }, true)
  return `${faultTexts.broke(operation)} ${issueTexts.offer(signature)}`
}

/**
 * The last line of a fault's report, which names a newer release. Its look on GitHub has 3 seconds, and nothing that fails
 * there keeps the report back.
 */
export async function lastLineOf($: EngineInterface, scope: Scope, report: FaultReport): Promise<string> {
  return (await orNull(() => describeUpdate($, scope, report))) ?? (await describeLook($))
}

/** Notes that the person has the whole report. Where that fails, a later conversation shows it once more. */
export async function keepShown($: EngineInterface, scope: Scope, signature: string): Promise<void> {
  const path = issueFile(scope.place.roots, signature)
  await orNull(() => changeJson($, scope, path, asIssue, () => ({ isShown: true })))
}

function unsaved(place: FaultPlace): Told {
  const isFirst = !isUnsavedTold
  isUnsavedTold = true
  return { text: faultTexts.unsaved(place.operation, place.isAnswered), isFirst }
}

/** The scope a fault is written with: a `.catch` has 15 seconds in all. `whatBars` is asked for the log's line alone. */
function scopeOf(scope: Scope | null, roots: Roots): Scope {
  return {
    place: scope?.place ?? { conversation: '', workspace: '', workspaceKey: '', roots },
    signal: new AbortController().signal,
    patience: { msLeft: Math.min(scope?.patience.msLeft ?? 5000, 5000) },
    whatBars: scope?.whatBars ?? (() => Promise.resolve(null)),
  }
}

/** The last scope, where it is this conversation's: the module goes on after a `/clear`, under another id. */
async function recallScope($: EngineInterface): Promise<Scope | null> {
  const conversation = await orNull(() => $.session.id())
  return lastScope?.place.conversation === conversation ? lastScope : null
}

async function orNull<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read()
  } catch {
    return null
  }
}

/** Counts the fault. It gives whether its report was shown on this computer before, or `null` where nothing was saved. */
async function saveIssue(
  $: EngineInterface,
  scope: Scope,
  report: FaultReport,
): Promise<{ readonly isShown: boolean } | null> {
  const { signature } = report
  const at = timeAt(await $.clock.now())
  let isShown = false
  const written = await changeJson($, scope, issueFile(scope.place.roots, signature), asIssue, (old) => {
    isShown = old?.isShown === true
    return { signature, count: (old?.count ?? 0) + 1, firstSeen: old?.firstSeen ?? at, lastSeen: at, report }
  })
  return written.kind === 'written' ? { isShown } : null
}

/** For `status`, which alone names a refused call. */
async function keepRefused($: EngineInterface, call: string): Promise<void> {
  const { value: refused = [] } = await $.state.get({ plugin: 'orchestra', key: 'refusedCalls' })
  if (refused.includes(call)) return
  await $.state.set({ plugin: 'orchestra', key: 'refusedCalls' }, [...refused, call])
}

async function isNews($: EngineInterface, signature: string): Promise<boolean> {
  if (toldMeanwhile.has(signature)) return false
  toldMeanwhile.add(signature)
  const told = await orNull(async () => (await $.state.get({ plugin: 'orchestra', key: 'toldFaults' })).value ?? [])
  if (told?.includes(signature)) return false
  await orNull(() => $.state.set({ plugin: 'orchestra', key: 'toldFaults' }, [...(told ?? []), signature]))
  return true
}

function readMode($: EngineInterface): Promise<string | null> {
  return orNull(async () => (await $.state.get({ plugin: 'engine', key: 'mode' })).value ?? null)
}

/** The type of the agent of this id: as Claude Code lists it, and where it lists none, that of each one orchestra sends out. */
function readAgentType($: EngineInterface, agentId: string | null): Promise<string | null> {
  if (agentId === null) return Promise.resolve(null)
  return orNull(async () => {
    const listed = (await $.agent.list()).find(({ id }) => id === agentId)?.type
    if (listed !== undefined) return listed
    const started = await findStarted($, agentId)
    return started.kind === 'found' ? checkType : null
  })
}

/** Each is `unknown` where it cannot be read. */
export async function readVersions($: EngineInterface): Promise<FaultReport['versions']> {
  const plugin = await orNull(async () => {
    const manifest = JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)) as { version: string }
    return manifest.version
  })
  const claudeCode = await orNull(async () => (await $.session.version()).version)
  return { plugin: plugin ?? 'unknown', claudeCode: claudeCode ?? 'unknown', system: await readSystem($) }
}

/** The system's name and its release, which no call of Claude Code's gives. */
async function readSystem($: EngineInterface): Promise<string> {
  if (systemRead !== null) return systemRead
  const name = (await orNull(async () => (await $.session.info()).platform)) ?? 'unknown'
  const release = await orNull(async () => {
    const limit = { timeoutMs: 3000 }
    if (name === 'windows') return (await $.process.run(['cmd.exe', '/c', 'ver'], limit)).stdout
    if (name === 'macos') return (await $.process.run(['sw_vers', '-productVersion'], limit)).stdout
    return (await $.process.run(['uname', '-r'], limit)).stdout
  })
  // The number alone, since whoever builds a kernel may put a name behind it.
  const number = /\d+(?:\.\d+)+/.exec(release ?? '')?.[0]
  if (number === undefined) return name
  systemRead = `${name} ${number}`
  return systemRead
}
