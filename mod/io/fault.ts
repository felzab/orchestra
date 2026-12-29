// Orchestra's own failure never stops the person, Claude or an agent.
//
// Each handler runs through `guard`, which alone sees the error's stack, and each registration in mod/index.ts has a `.catch`
// that calls `afterFault` and lets the action go on by `next(e)`. There alone a second `next(e)` runs nothing twice, and a
// handler that ran out of its time comes there without having thrown. Where what lies beneath failed, the failure is Claude
// Code's own: it is recorded nowhere, and nothing beneath runs again.
import type { EngineInterface, HookFailure } from 'claude-code'
import { checkType, digestOf } from '../core/names.ts'
import type { JsonObject } from '../core/types.ts'
import { faultTexts } from '../text/fault.ts'
import { findAgent } from './agents.ts'
import { readTime } from './scope.ts'
import { readGiven } from './settings.ts'
import { addLines, dataFolder, FileTrouble } from './store.ts'

/** Where an error came up. */
export interface FaultPlace {
  readonly event: string
  /** The tool of orchestra's own that was running, by its name after `mcp__orchestra__`. */
  readonly tool?: string
  /** Left out for the main conversation. */
  readonly agentId?: string | undefined
  /** Whether what the event answers says it, so that it is not shown as well. */
  readonly isAnswered?: boolean
}

/** A line of `faults.jsonl`. `report` alone may be published: it holds structured values and no text of an error. */
export interface Fault {
  readonly at: string
  readonly conversation: string
  /** The work the conversation held, by which `/orchestra:issue` finds the faults of all its conversations, or `null`. */
  readonly work: string | null
  readonly report: FaultReport
}

interface FaultReport {
  /** The first 12 hex digits of the SHA-256 of the error's class, its first frame and the event. */
  readonly signature: string
  readonly versions: { readonly plugin: string; readonly claudeCode: string; readonly system: string }
  readonly where: JsonObject
  readonly what: JsonObject
}

/**
 * A failure of what lies beneath a hook, Claude Code's own and never orchestra's: what `next` rejected with, as `cause`.
 * `guard` throws it on unrecorded, and the `.catch`, finding `next` called, leaves Claude Code's outcome as it came.
 */
class FailedBeneath extends Error {
  constructor(cause: unknown) {
    super(messageOf(cause), { cause })
  }
}

/** The rest of the chain for a handler that goes on by itself, whose failure is marked as Claude Code's own. */
export const onward =
  <E, R>(next: (e: E) => Promise<R>) =>
  async (e: E): Promise<R> => {
    try {
      return await next(e)
    } catch (error) {
      throw new FailedBeneath(error)
    }
  }

/** The words of what was thrown, which need not be an error. */
const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/**
 * Runs a handler. Where it throws, the fault is recorded and shown, and the error goes on to the registration's `.catch`.
 * `signal` is the handler's own, which tells that Claude Code has given up on it: its calls reject for that alone then.
 */
export async function guard<T>($: EngineInterface, place: FaultPlace, signal: AbortSignal, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (!signal.aborted && !(error instanceof FailedBeneath)) await recordFault($, place, error)
    throw error
  }
}

/** For a `.catch`: records what `guard` could not see, a handler that ran out of its time. */
export async function afterFault($: EngineInterface, place: FaultPlace, { kind }: HookFailure): Promise<string> {
  if (kind === 'throw') return faultTexts.stopped
  return recordFault($, place, Object.assign(new Error(), { name: 'TimeoutError', stack: '' }))
}

/** What the `.catch` of a hook has as its `next`. */
interface CaughtNext<E, R> {
  (e: E): Promise<R>
  readonly called: boolean
  readonly error: HookFailure
}

/**
 * The `.catch` of a hook whose action goes on past a fault. Where the hook had called `next`, it counts as absent: what lies
 * beneath has run by then, and Claude Code's own outcome stands.
 */
export async function letGoOn<E, R>($: EngineInterface, place: FaultPlace, e: E, next: CaughtNext<E, R>): Promise<R | undefined> {
  if (next.called) return undefined
  await afterFault($, place, next.error)
  return next(e)
}

/**
 * What a step gives, or `null` where it breaks: that is recorded and shown, and what comes behind the step goes on. Claude Code
 * gives up on a handler by rejecting its calls, so the next call of the handler rejects too.
 */
export async function orFault<T>($: EngineInterface, place: FaultPlace, step: () => Promise<T>): Promise<T | null> {
  try {
    return await step()
  } catch (error) {
    await recordFault($, place, error)
    return null
  }
}

/** The faults that each conversation was told of, as `<conversation> <what>`. */
const told = new Set<string>()
/** The calls of Claude Code's that were refused to orchestra, such as `$.process.run`, which `status` names. */
const refused = new Set<string>()
export const refusedCalls = (): readonly string[] => [...refused]

/**
 * Records a fault once in a conversation, shows the person its sentence then, and gives the sentence. A call that Claude Code
 * refused, a full disk and a file that cannot be used are no faults of the program's, and are not recorded. It never throws.
 */
export async function recordFault($: EngineInterface, place: FaultPlace, error: unknown): Promise<string> {
  const message = messageOf(error)
  const call = refusedCallIn(message)
  if (call !== null) {
    refused.add(call)
    return faultTexts.refused(call)
  }
  const conversation = await orNull(() => $.session.id())
  const isNews = (what: string): boolean => {
    const key = `${conversation ?? ''} ${what}`
    const isFirst = !told.has(key)
    told.add(key)
    return isFirst
  }
  const show = (text: string, isFirst: boolean): string => {
    // One line, which stays in the conversation, where a toast goes after some seconds.
    $.ui.log(text, { to: isFirst && place.isAnswered !== true ? 'transcript' : 'debug' })
    return text
  }
  if (error instanceof FileTrouble) return show(faultTexts.file(message), isNews(message))
  if (readFailed(message)?.code === 'ENOSPC') return show(faultTexts.full, isNews('ENOSPC'))

  const { tool = null } = place
  try {
    const report = await describeFault($, place, error)
    const { values } = await readGiven($, 'person', '')
    const work = await orNull(async () => (await $.state.get({ plugin: 'orchestra', key: 'heldWork' })).value ?? null)
    const fault: Fault = { at: await readTime($), conversation: conversation ?? '', work, report }
    // No call stands between these, so that of two faults at the same moment one alone is the first.
    const isReported = [...told].some((key) => key.startsWith(`${conversation ?? ''} fault `))
    const isFirst = isNews(`fault ${report.signature}`)
    if (isFirst) await addLines($, `${await dataFolder($)}/faults.jsonl`, [fault])
    return show(faultTexts.recorded(tool, report.signature, !isReported && values.faultReports !== 'never'), isFirst)
  } catch {
    return show(faultTexts.unsaved(tool), isNews('unsaved'))
  }
}

async function orNull<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read()
  } catch {
    return null
  }
}

// What a fault holds

async function describeFault($: EngineInterface, { event, tool, agentId }: FaultPlace, error: unknown): Promise<FaultReport> {
  const { name, message, stack } = partsOf(error)
  const frames = framesOf(message, stack)
  const known = knownMessage(message)
  const signature = (await digestOf([name, frames[0] ?? known?.call ?? '', event].join('\n'))).slice(0, 12)
  const type = agentId === undefined ? null : ((await orNull(() => findAgent($, agentId)))?.type ?? '')
  const mode = await orNull(async () => (await $.state.get({ plugin: 'engine', key: 'mode' })).value ?? null)
  return {
    signature,
    versions: await readVersions($),
    where: {
      event,
      ...(tool === undefined ? {} : { tool }),
      ...(type === null ? {} : { agent: type === checkType ? checkType : 'another agent' }),
      ...(mode === null ? {} : { permissionMode: mode }),
    },
    what: { class: name, frames, ...(known === null ? {} : { message: known.text }) },
  }
}

/** Each is `unknown` where it cannot be read. */
export async function readVersions($: EngineInterface): Promise<FaultReport['versions']> {
  const plugin = await orNull(async () => {
    const manifest = await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)
    return (JSON.parse(manifest) as { readonly version: string }).version
  })
  const claudeCode = await orNull(async () => (await $.session.version()).version)
  const system = await orNull(async () => (await $.session.info()).platform ?? null)
  return { plugin: plugin ?? 'unknown', claudeCode: claudeCode ?? 'unknown', system: system ?? 'unknown' }
}

function partsOf(error: unknown): { readonly name: string; readonly message: string; readonly stack: string } {
  if (!(error instanceof Error)) return { name: typeof error, message: '', stack: '' }
  // Claude Code's own errors are of the class `Error` and bear their name in a field.
  const name = [error.constructor.name, error.name].find((one) => /^[A-Z][A-Za-z]*$/.test(one) && one !== 'Error')
  return { name: name ?? 'Error', message: error.message, stack: error.stack ?? '' }
}

/**
 * The plugin's own frames, each as `readText:12`: the function and its line in the compiled text. Claude Code names no file in
 * a stack, and the number it gives in its place differs with what was thrown before, so it is left out.
 */
function framesOf(message: string, stack: string): readonly string[] {
  // A message may hold lines that look like frames, so the stack is read behind it.
  const start = stack.indexOf(message)
  if (start < 0) return []
  // Where the memory was swept before anybody read the stack, `unknown` stands in the place of `[source:4]`. Claude Code's
  // own frames keep the name of their file then.
  const frame = /^\s+at (?:(?:async |new )*([\w$.]+|<anonymous>) )?\(?(?:\[source:\d+\]|unknown):(\d+):\d+\)?$/gm
  return [...stack.slice(start + message.length).matchAll(frame)].map(([, name = '<anonymous>', line = '']) => `${name}:${line}`)
}

/** Claude Code's `<plugin>: $.fs.read(<path>) failed: ENOENT`, taken apart. */
function readFailed(message: string): { readonly call: string; readonly code: string } | null {
  const found = /^[\w-]+: (\$(?:\.\w+)+)\(.*\) failed(?: to start)?: (E[A-Z]+)/s.exec(message)
  return found && { call: found[1] ?? '', code: found[2] ?? '' }
}

/**
 * The call in Claude Code's `<plugin>: $.process.run: <reason>`, which says that it would not make it, or `null`. What it says
 * of a wrong argument or of no answer in time has the same form and is a fault.
 */
function refusedCallIn(message: string): string | null {
  const [, call = null, reason = ''] = /^[\w-]+: (\$(?:\.\w+)+): (.*)$/s.exec(message) ?? []
  return / \(host check\)$|\bdid not answer within\b/.test(reason) ? null : call
}

/**
 * The program's own list of messages, each with its values left out. A message that is not on it stays out of the report, since
 * it may hold a path, a name or a key. `call` is the call of Claude Code's that the message names.
 */
function knownMessage(message: string): { readonly text: string; readonly call: string | null } | null {
  const failed = readFailed(message)
  if (failed) return { text: `${failed.call}(...) failed: ${failed.code}`, call: failed.call }
  const answered = /^[\w-]+: (?:\$\.)?(\w+(?:\.\w+)+): .*( \(host check\)$|\bdid not answer within\b)/s.exec(message)
  if (answered) {
    const call = `$.${answered[1] ?? ''}`
    return { text: `${call}: ${answered[2]?.startsWith(' ') ? 'a wrong argument' : 'no answer'}`, call }
  }
  const plain = [
    /^(?:undefined|null) is not an object(?= \(evaluating )/,
    /is not a function(?=\. \(In )/,
    /^JSON Parse error(?=: )/,
  ]
  const text = plain.map((form) => form.exec(message)?.[0]).find((found) => found !== undefined)
  return text === undefined ? null : { text, call: null }
}
