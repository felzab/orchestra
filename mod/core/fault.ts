// What orchestra says of a fault of its own: structured values and never free text.
import { toHex } from './time.ts'
import type { JsonObject } from './types.ts'

/**
 * What an operation throws where one of its steps breaks, so that its answer can name the step. `step` is a text that
 * stands in the program, with no value in it: the record of the fault holds it, and that may be published.
 */
export class StepFailed extends Error {
  readonly step: string

  constructor(step: string, cause: unknown) {
    super(step, { cause })
    this.name = 'StepFailed'
    this.step = step
  }
}

/** Where an error came up. `payload` is the event's, of which the fault keeps names and types alone. */
export interface FaultPlace {
  readonly event: string
  /** The operation, where one was running. */
  readonly operation: string | null
  readonly tool: string | null
  /** `null` for the main conversation. */
  readonly agentId: string | null
  readonly payload: unknown
  /** Whether the sentence on the fault is itself what the person is answered, so that it is not shown as well. */
  readonly isAnswered?: boolean
}

/** What Claude Code is asked for once there is a fault, each `null` where it gave no answer. */
export interface Asked {
  readonly agentType: string | null
  readonly permissionMode: string | null
}

export interface FaultReport {
  /** The first 12 hex digits of the SHA-256 of the error's class, its first frame, the event and the step it names. */
  readonly signature: string
  readonly versions: { readonly plugin: string; readonly claudeCode: string; readonly system: string }
  readonly where: JsonObject
  readonly what: JsonObject
  readonly payload: JsonObject
  /** The kinds of the last twenty log lines, each with its count. */
  readonly around: Readonly<Record<string, number>>
}

/** An error whose stack is lost or never was, as where Claude Code gave up on a handler. */
interface Stackless {
  readonly name: string
  readonly message: string
}

/**
 * What is no fault, though it was thrown: Claude Code or a company's guard refused a call, or another program holds a file
 * and so refused its rename or removal. `null` where it is one.
 */
export type NoFault =
  { readonly kind: 'refused'; readonly call: string } | { readonly kind: 'held'; readonly file: string }

export function whyNoFault(error: unknown): NoFault | null {
  for (const { message } of causesOf(error)) {
    const failed = readFailed(message)
    if (failed && /^\$\.fs\.(rename|remove)$/.test(failed.call) && /^(EPERM|EBUSY|EACCES)$/.test(failed.code)) {
      return { kind: 'held', file: failed.value }
    }
    const answered = readAnswered(message)
    if (answered !== null) return { kind: 'refused', call: answered }
  }
  return null
}

export async function describeFault(
  error: unknown,
  place: FaultPlace,
  asked: Asked,
  versions: FaultReport['versions'],
  around: FaultReport['around'],
): Promise<FaultReport> {
  const causes = causesOf(error)
  const { name, message } = causes.at(-1) ?? { name: 'Error', message: '' }
  // A failed call of Claude Code's carries no frame of the plugin's, and the error that wraps it does.
  const frames = causes.map(framesOf).findLast((found) => found.length > 0) ?? []
  const known = knownMessage(message)
  const first = frames[0] ?? known?.call ?? ''
  const steps = causes.map(({ step }) => step).filter((step) => step !== '')
  const { event, operation, tool, agentId, payload } = place
  return {
    signature: await digest([name, first, event, ...steps].join('\n')),
    versions,
    where: {
      event,
      ...(operation === null ? {} : { operation }),
      ...(steps.length === 0 ? {} : { step: steps.join(', ') }),
      ...(tool === null ? {} : { tool: isPublic(tool) ? tool : 'a connected tool' }),
      ...(agentId === null ? {} : { agent: ownAgent.test(asked.agentType ?? '') ? asked.agentType : 'another agent' }),
      ...(asked.permissionMode === null ? {} : { permissionMode: asked.permissionMode }),
    },
    what: { class: name, frames, ...(known === null ? {} : { message: known.text }) },
    payload: shapeOf(payload, tool),
    around,
  }
}

async function digest(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return toHex(new Uint8Array(bytes)).slice(0, 12)
}

interface Cause extends Stackless {
  readonly stack: string
  /** The step of an operation that it names, or an empty text. */
  readonly step: string
}

/** The error and what caused it, the outermost first. */
function causesOf(error: unknown): readonly Cause[] {
  const causes: Cause[] = []
  // Five are more than the program ever wraps, and an end to errors that name each other.
  for (let next = error; causes.length < 5;) {
    causes.push(readError(next))
    if (!(next instanceof Error) || next.cause === undefined) break
    next = next.cause
  }
  return causes
}

function readError(error: unknown): Cause {
  if (typeof error !== 'object' || error === null) return { name: typeof error, message: '', stack: '', step: '' }
  const { name, message, stack } = error as Readonly<Record<string, unknown>>
  // Claude Code's own errors are of the class `Error` and bear their name in a field.
  const names = [error instanceof Error ? error.constructor.name : 'Error', name]
  const isName = (one: unknown): one is string => typeof one === 'string' && /^[A-Z][A-Za-z]*$/.test(one)
  return {
    name: names.filter(isName).find((one) => one !== 'Error') ?? 'Error',
    message: typeof message === 'string' ? message : '',
    stack: typeof stack === 'string' ? stack : '',
    step: error instanceof StepFailed ? error.step : '',
  }
}

/**
 * The plugin's own frames, each as `readText:12`: the function and its line in the compiled text. Claude Code names no
 * file in a stack, and the number it gives in its place differs with what was thrown before, so it is left out.
 */
function framesOf({ message, stack }: Cause): readonly string[] {
  // A message may hold lines that look like frames, so the stack is read behind it.
  const start = stack.indexOf(message)
  if (start < 0) return []
  const frame = /^\s+at (?:(?:async |new )*([\w$.]+|<anonymous>) )?\(?\[source:\d+\]:(\d+):\d+\)?$/gm
  return [...stack.slice(start + message.length).matchAll(frame)].map(
    ([, name = '<anonymous>', line = '']) => `${name}:${line}`,
  )
}

/** Claude Code's `<plugin>: $.fs.read(<path>) failed: ENOENT`, taken apart. */
function readFailed(message: string): { readonly call: string; readonly value: string; readonly code: string } | null {
  const found = /^[\w-]+: (\$(?:\.\w+)+)\((.*)\) failed(?: to start)?: (E[A-Z]+)/s.exec(message)
  return found && { call: found[1] ?? '', value: found[2] ?? '', code: found[3] ?? '' }
}

/**
 * The call in Claude Code's `<plugin>: $.env.set: <reason>`, which says that it would not make it. What it says of a
 * wrong argument or of no answer in time has the same form and is a fault.
 */
function readAnswered(message: string): string | null {
  const [, call = null, reason = ''] = /^[\w-]+: (\$(?:\.\w+)+): (.*)$/s.exec(message) ?? []
  return / \(host check\)$|\bdid not answer within\b/.test(reason) ? null : call
}

/**
 * The program's own list of messages, each with its values left out. A message that is not on it stays out of the
 * report, since it may hold a path, a name or a key. `call` is the call of Claude Code's that the message names.
 */
function knownMessage(message: string): { readonly text: string; readonly call: string | null } | null {
  const failed = readFailed(message)
  if (failed) return { text: `${failed.call}(...) failed: ${failed.code}`, call: failed.call }
  const refused = /^[\w-]+: (?:\$\.)?(\w+(?:\.\w+)+): .*( \(host check\)$|\bdid not answer within\b)/s.exec(message)
  if (refused) {
    const call = `$.${refused[1] ?? ''}`
    return { text: `${call}: ${refused[2]?.startsWith(' ') ? 'a wrong argument' : 'no answer'}`, call }
  }
  const plain = [
    /^(?:undefined|null) is not an object(?= \(evaluating )/,
    /is not a function(?=\. \(In )/,
    /^JSON Parse error(?=: )/,
  ]
  const text = plain.map((form) => form.exec(message)?.[0]).find((found) => found !== undefined)
  return text === undefined ? null : { text, call: null }
}

const ownAgent = /^orchestra:[a-z-]+$/

/**
 * Claude Code's own tools, as https://code.claude.com/docs/en/tools-reference lists them. One that is missing here is
 * called a connected tool, which gives nothing away.
 */
const builtInTools: readonly string[] = [
  'Agent',
  'Artifact',
  'AskUserQuestion',
  'Bash',
  'CodeHost',
  'CronCreate',
  'CronDelete',
  'CronList',
  'Edit',
  'EndConversation',
  'EnterPlanMode',
  'EnterWorktree',
  'ExitPlanMode',
  'ExitWorktree',
  'Glob',
  'Grep',
  'ListAgents',
  'ListMcpResourcesTool',
  'ListPlugins',
  'ListSkills',
  'LSP',
  'McpEvents',
  'Monitor',
  'NotebookEdit',
  'PowerShell',
  'propose_skills',
  'PushNotification',
  'Read',
  'ReadMcpResourceTool',
  'RemoteTrigger',
  'REPL',
  'ReportFindings',
  'ScheduleWakeup',
  'SearchPlugins',
  'SearchSkills',
  'SendFeedback',
  'SendMessage',
  'SendUserFile',
  'ShareOnboardingGuide',
  'Skill',
  'SubagentHandback',
  'SuggestPluginInstall',
  'SuggestSkills',
  'TaskCreate',
  'TaskGet',
  'TaskList',
  'TaskOutput',
  'TaskStop',
  'TaskUpdate',
  'TodoWrite',
  'ToolSearch',
  'WaitForMcpServers',
  'WebFetch',
  'WebSearch',
  'Workflow',
  'Write',
]

function isPublic(tool: string): boolean {
  return builtInTools.includes(tool) || /^mcp__orchestra__[a-z-]+$/.test(tool)
}

/** The fields Claude Code itself puts beside the arguments of a tool, which stand in the event of `tool.call` as well. */
const callFields: readonly string[] = ['tool', 'tool_use_id', 'agentId', 'consent', 'requestMeta', 'provider', 'for']

/** The names and types of the payload's fields. Under a tool that is not built in, the names of its own are left out. */
function shapeOf(payload: unknown, tool: string | null): JsonObject {
  const fields = fieldsOf(payload)
  if (tool !== null && !builtInTools.includes(tool)) {
    const own = fields.filter(([name]) => callFields.includes(name))
    return { ...Object.fromEntries(own), ...(own.length < fields.length ? { input: 'an object' } : {}) }
  }
  const shape: JsonObject = Object.fromEntries(fields)
  const hasInput = tool !== null && typeof payload === 'object' && payload !== null && 'input' in payload
  return hasInput ? { ...shape, input: Object.fromEntries(fieldsOf(payload.input)) } : shape
}

function fieldsOf(value: unknown): readonly (readonly [string, string])[] {
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).map(([name, field]) => [name, typeNameOf(field)])
}

function typeNameOf(value: unknown): string {
  if (value === null) return 'null'
  return Array.isArray(value) ? 'array' : typeof value
}
