// Orchestra's own failure never stops the person, Claude or an agent.
//
// Each handler runs through `guard`, which alone sees the error's stack, and each registration in mod/index.ts carries a
// `.catch` that calls `afterFault` and lets the action go on by `next(e)`. There alone a second `next(e)` runs nothing
// twice, and a handler that ran out of its time comes there without having thrown.
import type { EngineInterface, HookFailure } from 'claude-code'
import { describeFault, whyNoFault } from '../core/fault.ts'
import type { FaultPlace, FaultReport } from '../core/fault.ts'
import { issueFile, logFolder, workFolder } from '../core/paths.ts'
import { asIssue, asLogLine, logKinds } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Place, Roots, Scope } from '../core/types.ts'
import { faultTexts } from '../text/faults.ts'
import { readHeld } from './holder.ts'
import { logLine } from './log.ts'
import { changeJson, findRoots, readLines } from './store.ts'

export interface Told {
  /** The sentence on the fault. The answer of an operation holds it each time. */
  readonly text: string
  /** Whether this conversation hears of this fault for the first time. It is false where nothing was a fault. */
  readonly isFirst: boolean
}

/** Where the conversation stood when a handler last knew it, for a fault that comes up before or after one does. */
let lastPlace: Place | null = null
/** What `guard` said of each throw, for the `.catch`, which is handed the error's message and no error. */
const toldOf = new Map<string, string>()
let isUnsavedTold = false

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
  const rule = whyNoFault(error)
  if (rule?.kind === 'held') return { text: faultTexts.held(rule.file), isFirst: false }
  if (rule?.kind === 'refused') {
    await orNull(() => keepRefused($, rule.call))
    return { text: faultTexts.refused(rule.call), isFirst: false }
  }
  try {
    const known = scope?.place ?? lastPlace
    const own = scopeOf(known, known?.roots ?? (await findRoots($)), scope?.patience.msLeft)
    const asked = { agentType: await readAgentType($, place.agentId), permissionMode: await readMode($) }
    const report = await describeFault(error, place, asked, await readVersions($), await readKinds($, own))
    if (!(await saveIssue($, own, report))) return unsaved(place)
    const { signature, versions, where, what, payload, around } = report
    // The file holds the fault by now, so a log that cannot be written takes nothing from it.
    if (known) await orNull(() => logLine($, own, 'fault', { signature, versions, where, what, payload, around }))
    return { text: faultTexts.recorded(place.operation, signature), isFirst: await isNews($, signature) }
  } catch {
    return unsaved(place)
  }
}

/**
 * Runs a handler, which hands its scope to `know` as soon as it has one. Where the handler throws, the fault is recorded,
 * the person is shown its sentence the first time, and the error is thrown on to the registration's `.catch`.
 */
export async function guard<T>(
  $: EngineInterface,
  place: FaultPlace,
  run: (know: (scope: Scope) => void) => Promise<T>,
): Promise<T> {
  const known: { scope: Scope | null } = { scope: null }
  try {
    return await run((scope) => {
      known.scope = scope
      lastPlace = scope.place
    })
  } catch (error) {
    // Where Claude Code has given up on the handler, its calls reject for that alone.
    const isStopped = known.scope?.signal.aborted === true
    const told = isStopped
      ? { text: faultTexts.stopped, isFirst: false }
      : await recordFault($, known.scope, error, place)
    toldOf.set(keyOfThrow(place, error instanceof Error ? error.message : String(error)), told.text)
    show($, told)
    throw error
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
  show($, told)
  return told.text
}

const keyOfThrow = (place: FaultPlace, message: string): string =>
  JSON.stringify([place.event, place.agentId, place.operation, message])

/**
 * A dim line of the conversation, which stays there, where a toast goes after some seconds and a notification reaches a
 * terminal alone. What need not be said again goes to the debug log.
 */
function show($: EngineInterface, { text, isFirst }: Told): void {
  $.ui.log(text, { to: isFirst ? 'transcript' : 'debug' })
}

function unsaved(place: FaultPlace): Told {
  const isFirst = !isUnsavedTold
  isUnsavedTold = true
  return { text: faultTexts.unsaved(place.operation), isFirst }
}

/** The scope a fault is written with: a `.catch` has 15 seconds in all, and no conversation is barred from writing one. */
function scopeOf(place: Place | null, roots: Roots, msLeft = 5000): Scope {
  return {
    place: place ?? { conversation: '', workspace: '', workspaceKey: '', roots },
    signal: new AbortController().signal,
    patience: { msLeft: Math.min(msLeft, 5000) },
    whatBars: () => Promise.resolve(null),
  }
}

async function orNull<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read()
  } catch {
    return null
  }
}

async function saveIssue($: EngineInterface, scope: Scope, report: FaultReport): Promise<boolean> {
  const { signature } = report
  const at = timeAt(await $.clock.now())
  const written = await changeJson($, scope, issueFile(scope.place.roots, signature), asIssue, (old) => ({
    signature,
    count: (old?.count ?? 0) + 1,
    firstSeen: old?.firstSeen ?? at,
    lastSeen: at,
    report,
    filed: old?.filed ?? null,
  }))
  return written.kind === 'written'
}

/** For `status`, which alone names a refused call. */
async function keepRefused($: EngineInterface, call: string): Promise<void> {
  const { value: refused = [] } = await $.state.get({ plugin: 'orchestra', key: 'refusedCalls' })
  if (refused.includes(call)) return
  await $.state.set({ plugin: 'orchestra', key: 'refusedCalls' }, [...refused, call])
}

async function isNews($: EngineInterface, signature: string): Promise<boolean> {
  const told = await orNull(async () => (await $.state.get({ plugin: 'orchestra', key: 'toldFaults' })).value ?? [])
  if (told?.includes(signature)) return false
  await orNull(() => $.state.set({ plugin: 'orchestra', key: 'toldFaults' }, [...(told ?? []), signature]))
  return true
}

function readMode($: EngineInterface): Promise<string | null> {
  return orNull(async () => (await $.state.get({ plugin: 'engine', key: 'mode' })).value ?? null)
}

function readAgentType($: EngineInterface, agentId: string | null): Promise<string | null> {
  if (agentId === null) return Promise.resolve(null)
  return orNull(async () => (await $.agent.list()).find(({ id }) => id === agentId)?.type ?? null)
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
  const name = (await orNull(async () => (await $.session.info()).platform)) ?? 'unknown'
  const release = await orNull(async () => {
    const limit = { timeoutMs: 3000 }
    if (name === 'windows') return (await $.process.run(['cmd.exe', '/c', 'ver'], limit)).stdout
    if (name === 'macos') return (await $.process.run(['sw_vers', '-productVersion'], limit)).stdout
    return (await $.process.run(['uname', '-r'], limit)).stdout
  })
  // The number alone, since whoever builds a kernel may put a name behind it.
  const number = /\d+(?:\.\d+)+/.exec(release ?? '')?.[0]
  return number === undefined ? name : `${name} ${number}`
}

/** The kinds of the last twenty lines in the log of the work this conversation holds, each with its count. */
async function readKinds($: EngineInterface, scope: Scope): Promise<FaultReport['around']> {
  const { conversation, roots } = scope.place
  const lines = await orNull(async () => {
    const held = await readHeld($, scope)
    if (held.kind !== 'found' || held.value.conversation !== conversation) return []
    return (await readLines($, logFolder(workFolder(roots, held.value.work)), asLogLine, 20)).items
  })
  const counts = new Map<string, number>()
  for (const { kind } of lines ?? []) {
    const name = logKinds.some((one) => one === kind) ? kind : 'another kind'
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return Object.fromEntries(counts)
}
