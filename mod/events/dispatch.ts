// The start of an agent: the `Agent` call, its spawn, and each request of its loop.
import type {
  AgentSpawnInput,
  AgentSpawnResult,
  EngineInterface,
  ToolCallInput,
  ToolCallResult,
  TurnStepInput,
} from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { findJob, typeOf, type Job } from '../core/jobs.ts'
import { modelOf, strongestAllows } from '../core/model.ts'
import { agentsFolder, briefFile, workFile, workFolder } from '../core/paths.ts'
import { promptFiles, promptOf } from '../core/prompt.ts'
import { asHelper, asWork, type Session } from '../core/records.ts'
import type { GoingOn, Refusal, Scope } from '../core/types.ts'
import { noteStarted } from '../io/agents.ts'
import { readSettings } from '../io/config.ts'
import { look } from '../io/holder.ts'
import { readJson, readText } from '../io/store.ts'
import { type Asking, passes, refuse, type Run, withUnsaved } from '../ops/do.ts'
import { briefTexts } from '../text/brief.ts'
import { dispatchRefusals } from '../text/dispatch.ts'
import { makeScope } from './session.ts'

/** Orchestra's three agent types, as the `Agent` call names them. A call of any other type passes as it was made. */
const ownTypes = new Set(['orchestra:writer', 'orchestra:runner', 'orchestra:reviewer'])

/** The tool's name, which stands for the dispatch in a refusal, a pass and the log's line on either. */
const tool = 'Agent'

/**
 * The fields an ordered dispatch keeps of the call: Claude Code's own beside the tool's arguments, the three that `brief`
 * gives besides the prompt and the isolation, and whether the coordinator waits for the agent. Any other, such as `cwd`,
 * would move the agent from where its type says it works. The prompt, model, effort and isolation are the order's.
 */
const kept = [
  'tool',
  'tool_use_id',
  'agentId',
  'requestMeta',
  'subagent_type',
  'name',
  'description',
  'run_in_background',
]

/**
 * The call as it was made, but that an agent of orchestra's runs on the model and effort its definition names: for a call
 * that a refusal's pass lets through, and for one that goes on past a fault of the handler. Any other agent's call is
 * given back as it is.
 */
export function onDefinition<E extends ToolCallInput>(e: E): E {
  const fields = e as unknown as Readonly<Record<string, unknown>>
  if (typeof fields.subagent_type !== 'string' || !ownTypes.has(fields.subagent_type)) return e
  const left = Object.entries(fields).filter(([field]) => field !== 'model' && field !== 'effort')
  return Object.fromEntries(left) as unknown as E
}

/**
 * The answer to an `Agent` call. A call of orchestra's own types, in a conversation that holds a live session, finds its
 * order by its `name`, and goes on by `goOn` with the prompt, model, effort and isolation the order calls for. Each path
 * that lets the call through calls `goOn` once, and a refusal never.
 */
export async function answerAgentCall<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
): Promise<ToolCallResult> {
  const fields = e as unknown as Readonly<Record<string, unknown>>
  const type = typeof fields.subagent_type === 'string' ? fields.subagent_type : ''
  if (!ownTypes.has(type)) return run.goOn(e)
  const scope = await makeScope($, run)
  run.know(scope)
  // Orchestra's agents belong to orchestra's sessions alone: elsewhere the call is the person's own.
  const live = await findLiveSession($, scope)
  if (live === null) return run.goOn(e)

  const agentId = e.agentId ?? null
  const call: Asking = {
    ...scope,
    caller: agentId === null ? 'coordinator' : 'agent',
    agentId,
    input: {},
    origin: null,
  }
  const unsaved: string[] = []
  const deny = async (refusal: Refusal): Promise<ToolCallResult> => ({
    deny: withUnsaved(unsaved, await refuse($, tool, call, refusal, unsaved)).text,
  })
  const name = typeof fields.name === 'string' && isName(fields.name) ? fields.name : null
  // Two agents would write one record, so neither `override` nor `unchecked` passes this.
  if (name !== null && (await hasStarted($, live.work, live.folder, name))) {
    return deny(standing(dispatchRefusals.started(name)))
  }
  /** A call with no order of its own, or of another type than its order's, which `override` and `unchecked` pass. */
  const unordered = async (reason: string): Promise<ToolCallResult> => {
    const refusal: Refusal = { reason, instead: null, isPassable: true }
    if (!(await passes($, tool, call, [refusal], unsaved))) return deny(refusal)
    // Passed, it goes on as it was made, with no record, on the model and effort its definition names.
    return withContext(await run.goOn(onDefinition(e)), unsaved)
  }
  if (name === null) return unordered(dispatchRefusals.noName)
  const order = await readOrder($, live.folder, name)
  if (order === null) return unordered(dispatchRefusals.noOrder(name, briefFile(live.folder, name)))
  const ordered = `orchestra:${typeOf(order.job)}`
  if (ordered !== type) return unordered(dispatchRefusals.otherType(name, ordered, type))

  const settings = await readSettings($, scope)
  const isPlanSession = live.session.name === `${live.work}-plan`
  // `brief` gives the call `model: "fable"` where the entry let the job have the strongest model. The person may have
  // lowered the entry since, so it is asked again here.
  const isStrongest = fields.model === 'fable'
  if (isStrongest && !strongestAllows(settings.layers, order.job, isPlanSession)) {
    const { value } = settings.inForce.strongestModelFor
    return deny(standing(dispatchRefusals.strongest(JSON.stringify(value), order.job)))
  }
  const { model, effort } = modelOf(settings.layers, isStrongest)
  const prompt = await promptFor($, scope, { order, isPlanSession, path: briefFile(live.folder, name) })
  // Claude Code's own look at the folder, the one by which it makes an agent's tree, as `brief` asks it.
  const copy = await $.vcs.detect({ path: scope.place.workspace })
  const agentType = typeOf(order.job)
  const hasTree =
    copy?.vcs === 'git' && (agentType === 'writer' || (agentType === 'runner' && order.job !== 'research'))
  const rewritten = {
    ...Object.fromEntries(Object.entries(fields).filter(([field]) => kept.includes(field))),
    prompt,
    model,
    effort,
    ...(hasTree ? { isolation: 'worktree' } : {}),
  }
  // Noted as the call goes on: a call in the foreground answers only once the agent has ended.
  const [result] = await Promise.all([run.goOn(rewritten as unknown as E), noteStarted($, live.work, name)])
  return result
}

/** A refusal that neither `override` nor `unchecked` passes. */
const standing = (reason: string): Refusal => ({ reason, instead: null, isPassable: false })

/** A name as `brief` gives it, which names a file in `briefs/` and no other. */
const isName = (name: string): boolean => /^[A-Za-z0-9][A-Za-z0-9-]*$/.test(name)

/** What the call's result carries besides, where a line of the log could not be written. */
function withContext(result: ToolCallResult, unsaved: readonly string[]): ToolCallResult {
  if (unsaved.length === 0 || result.deny !== undefined) return result
  return { ...result, context: [...(result.context ?? []), ...new Set(unsaved)] }
}

interface Live {
  /** The name of the work. */
  readonly work: string
  /** Its folder. */
  readonly folder: string
  readonly session: Session
}

/**
 * The session of the work this conversation holds, where it has no end. A record that cannot be read tells nothing, so
 * the call then goes on as it was made: the definitions name the model, and the call `brief` gave holds the isolation.
 */
async function findLiveSession($: EngineInterface, scope: Scope): Promise<Live | null> {
  const standing = await look($, scope)
  if (standing.kind !== 'holds') return null
  const folder = workFolder(scope.place.roots, standing.held.work)
  const read = await readJson($, workFile(folder), asWork)
  if (read.kind !== 'found' || read.value.end !== null) return null
  const session = findOpenSession(read.value)
  return session === null ? null : { work: standing.held.work, folder, session }
}

/**
 * Whether an agent of this name has started: its record stands, Claude Code's list of agents names it however it ended,
 * or this conversation started it in this process, which `noteStarted` says.
 */
async function hasStarted($: EngineInterface, work: string, folder: string, name: string): Promise<boolean> {
  const record = await readJson($, `${agentsFolder(folder)}/${name}.json`, asHelper)
  if (record.kind !== 'missing') return true
  if ((await $.agent.list()).some((agent) => agent.name === name)) return true
  const { value: isOurs = false } = await $.state.get({
    plugin: 'orchestra',
    key: 'startedAgents',
    id: `${work}/${name}`,
  })
  return isOurs
}

/** What the dispatch reads of an order: its job, by its header, and the paths it lists. */
interface OrderRead {
  readonly job: Job
  readonly paths: readonly string[]
  readonly text: string
}

/**
 * The order, or `null` where none can be read, where its header names no job, or where its first line names another
 * agent. A file system that ignores case opens `S1-BUILD`'s order for `s1-build`, a name nothing has noted as started.
 */
async function readOrder($: EngineInterface, folder: string, name: string): Promise<OrderRead | null> {
  const found = await readText($, briefFile(folder, name))
  if (found.kind !== 'found') return null
  const text = found.value
  const [header = ''] = text.split('\n\n')
  const [first, ...lines] = header.split('\n')
  if (first !== briefTexts.agent(name)) return null
  const prefix = briefTexts.job('')
  const line = lines.find((one) => one.startsWith(prefix))
  const job = findJob(line?.slice(prefix.length) ?? '')
  if (job.kind !== 'job') return null
  return { job: job.job, paths: pathsIn(text), text }
}

/**
 * The paths the order lists under its heading, the item's and the call's own, which `brief` rendered it with. Notes
 * cannot open such a heading, since the renderer indents a line of theirs that opens with `#`.
 */
function pathsIn(text: string): readonly string[] {
  const heading = `## ${briefTexts.paths}\n\n`
  const start = text.indexOf(`\n${heading}`)
  if (start === -1) return []
  const body = text.slice(start + heading.length + 1).split('\n\n')[0] ?? ''
  return body
    .split('\n')
    .map((line) => /^- `(.*)`$/.exec(line)?.[1])
    .filter((path) => path !== undefined)
}

/** The prompt that stands in place of the coordinator's. A page that cannot be read is left out; its source names it. */
async function promptFor(
  $: EngineInterface,
  scope: Scope,
  { order, isPlanSession, path }: { readonly order: OrderRead; readonly isPlanSession: boolean; readonly path: string },
): Promise<string> {
  const files = promptFiles($.plugin.root, scope.place.workspace, { job: order.job, paths: order.paths, isPlanSession })
  const part = async (file: string) => {
    const found = await readText($, file)
    return found.kind === 'found' ? { path: file, text: found.value } : null
  }
  const [pages, goalAdditions, jobPage] = await Promise.all([
    Promise.all(files.pages.map(part)),
    part(files.goalAdditions),
    part(files.jobPage),
  ])
  return promptOf({
    pages: pages.filter((page) => page !== null),
    goalAdditions,
    jobPage,
    order: { path, text: order.text },
  })
}

/**
 * The answer to a spawn. It lets the agent start by `goOn`, or refuses it with `{ deny }` before it calls `goOn`: a refusal
 * after `goOn` fails the hook, whose `.catch` then lets the agent start all the same.
 */
export function answerSpawn(
  $: EngineInterface,
  e: AgentSpawnInput,
  run: GoingOn<AgentSpawnInput, AgentSpawnResult>,
): Promise<AgentSpawnResult> {
  return run.goOn(e)
}

/** Takes note of one request of a loop, which goes on as it is. */
export function noteStep($: EngineInterface, e: TurnStepInput, run: Run): Promise<void>
export function noteStep(): Promise<void> {
  return Promise.resolve()
}
