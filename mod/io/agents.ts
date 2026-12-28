// An agent's name, which work it belongs to, and whether it runs. Whatever needs one of them asks here, so that each is
// decided in one place.
import type { AgentStatus, EngineInterface } from 'claude-code'
import { jobs, plainTypes, typeOf, type AgentType, type Job } from '../core/jobs.ts'
import { readFacts, succeedsIn } from '../core/order.ts'
import { agentsFolder, briefFile, briefsFolder, ledgerFolder, logFolder, startedFile, workFolder } from '../core/paths.ts'
import {
  asHelper,
  asLedgerLine,
  asLogLine,
  asStarted,
  type Helper,
  isOfKind,
  openEntries,
  type Started,
  type Work,
} from '../core/records.ts'
import { freeCheckName, isCheckName } from '../core/simple.ts'
import type { Found, Gathered, Scope, Unreadable } from '../core/types.ts'
import { look, readHeld, type Standing } from './holder.ts'
import { findRoots, reach, readEntries, readJson, readLines, readText } from './store.ts'
import { findAllWorks } from './works.ts'

/** The next free name, or why the folder of orders could not be read, since a name is never given twice. */
export type NameFound =
  { readonly kind: 'name'; readonly name: string } | { readonly kind: 'unreadable'; readonly file: Unreadable }

/**
 * The name of the next agent of an item and a job: `<item>-<JOB>`, as `S7-REVIEW-CODE`, then `-2`, `-3` and on. The
 * orders in `briefs/` decide it, since one that was never dispatched has no record and still holds its name. Those of the
 * other works of this conversation count too: Claude Code refuses a message to a name that two of its agents had. `folder`
 * is the work's. The name is free when it is read and is not kept for the caller: whoever writes the order with it takes it,
 * and asks again where another order has taken it meanwhile.
 */
export async function nextName($: EngineInterface, folder: string, item: string, job: Job): Promise<NameFound> {
  const base = `${item}-${job.toUpperCase()}`
  const listed = await reach($, briefsFolder(folder), $.fs.list(briefsFolder(folder)))
  if (listed.kind === 'unreadable') return listed
  const own = listed.kind === 'found' ? listed.value.map(({ name }) => name) : []
  const numbers = [...own, ...(await namesBeside($, folder)).map((name) => `${name}.md`)].flatMap((name) => {
    if (name === `${base}.md`) return [1]
    const number = name.startsWith(`${base}-`) ? /^([1-9]\d*)\.md$/.exec(name.slice(base.length + 1))?.[1] : undefined
    return number === undefined ? [] : [Number(number)]
  })
  const last = Math.max(0, ...numbers)
  return { kind: 'name', name: last === 0 ? base : `${base}-${String(last + 1)}` }
}

/** The name of the next agent that checks a work without a plan. `names` are those the work has, and `folder` is as above. */
export async function nextCheckName($: EngineInterface, folder: string, names: readonly string[]): Promise<string> {
  return freeCheckName([...names, ...(await namesBeside($, folder))])
}

/** The names in the orders of each other work that this conversation worked on. What cannot be read of one is passed over. */
async function namesBeside($: EngineInterface, folder: string): Promise<readonly string[]> {
  const [roots, conversation] = await Promise.all([findRoots($), $.session.id()])
  const isHere = ({ sessions }: Work): boolean => sessions.some(({ conversations }) => conversations.some(({ id }) => id === conversation))
  const others = (await findAllWorks($, roots)).items.filter(isHere).map(({ name }) => workFolder(roots, name)).filter((one) => one !== folder)
  const listed = await Promise.all(others.map((one) => reach($, briefsFolder(one), $.fs.list(briefsFolder(one)))))
  return listed.flatMap((one) => (one.kind === 'found' ? one.value.flatMap(({ name }) => (name.endsWith('.md') ? [name.slice(0, -'.md'.length)] : [])) : []))
}

/** An order in a work's `briefs/`: its agent's name, its path, its text, and the agent whose work it takes up, or `null`. */
export interface Filed {
  readonly name: string
  readonly path: string
  readonly text: string
  readonly succeeds: string | null
}

/**
 * Each order in the work's folder `folder`, the oldest first as the numbers of the names count (`S1-BUILD-10` after
 * `S1-BUILD-2`), with each file that could not be read, the folder itself among them. The first block of an order names
 * the agent whose work it takes up, by its line `Succeeds:`. Whoever asks which order takes up whose work asks here.
 */
export async function readOrders($: EngineInterface, folder: string): Promise<Gathered<Filed>> {
  const listed = await reach($, briefsFolder(folder), $.fs.list(briefsFolder(folder)))
  if (listed.kind === 'unreadable') return { items: [], unreadable: [listed.file] }
  const names = (listed.kind === 'found' ? listed.value : [])
    .map(({ name }) => name)
    .filter((name) => name.endsWith('.md'))
    .map((file) => file.slice(0, -'.md'.length))
    .sort((one, other) => one.localeCompare(other, 'en', { numeric: true }))
  const read = await Promise.all(
    names.map(async (name) => ({ name, text: await readText($, briefFile(folder, name)) })),
  )
  return {
    items: read.flatMap(({ name, text }) =>
      text.kind === 'found'
        ? [{ name, path: briefFile(folder, name), text: text.value, succeeds: succeedsIn(text.value) }]
        : [],
    ),
    unreadable: read.flatMap(({ text }) => (text.kind === 'unreadable' ? [text.file] : [])),
  }
}

/**
 * The names of the agents whose order holds one of these ids of requirements, or is for one of these items, and who may
 * still work by it: each that is under way, each whose start is held back, since the order goes out as it stands, and each
 * writer whose work has neither landed nor was given up, nor taken up by an agent that has started. A message continues a
 * writer that was stopped or failed too. A writer whose order holds no requirement, as for a document of a session that
 * plans, counts only until it has ended, since nothing of it lands. `folder` is the work's. A file that cannot be read
 * names nobody.
 */
export async function findOrdered(
  $: EngineInterface,
  folder: string,
  ids: readonly string[],
  items: readonly string[] = [],
): Promise<readonly string[]> {
  const { items: orders } = await readOrders($, folder)
  const ordered = orders.flatMap(({ name, text }) => {
    const facts = readFacts(text, name)
    if (facts === null) return []
    const { item, job, requirements } = facts
    const isOld = requirements.some((id) => ids.includes(id)) || (item !== null && items.includes(item))
    return isOld ? [{ name, lands: typeOf(job) === 'writer' && requirements.length > 0 }] : []
  })
  if (ordered.length === 0) return []
  const [agents, log, ledger] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, logFolder(folder), asLogLine),
    readLines($, ledgerFolder(folder), asLedgerLine),
  ])
  const records = new Map(agents.items.map(({ id, value }) => [id, value]))
  const held = new Set(openEntries(ledger.items).flatMap(({ kind, agent }) => (kind === 'dispatch' ? [agent] : [])))
  const takenUp = new Set(orders.flatMap(({ name, succeeds }) => (records.has(name) ? [succeeds] : [])))
  const settled = new Set<string | null>()
  for (const line of log.items) {
    if (isOfKind(line, 'landed') || isOfKind(line, 'discarded')) settled.add(line.agent)
    // A later round of the same agent has ended, with a report or without one.
    else if ((line.kind === 'reported' || line.kind === 'ended') && typeof line.agent === 'string') {
      settled.delete(line.agent)
    }
  }
  const isMeant = ({ name, lands }: (typeof ordered)[number]): boolean => {
    const record = records.get(name)
    if (held.has(name)) return true
    if (record === undefined) return false
    return isUnderWay(record) || (lands && !settled.has(name) && !takenUp.has(name))
  }
  return ordered.filter(isMeant).map(({ name }) => name)
}

/** A name as `brief` gives an agent, which names a file in `briefs/` and in `agents/` and no other. */
export const isName = (name: string): boolean => /^[A-Za-z0-9][A-Za-z0-9-]*$/.test(name)

/** The file of an agent's record in its work's folder. */
export const recordFile = (folder: string, name: string): string => `${agentsFolder(folder)}/${name}.json`

/**
 * Whether an agent of this name has started in the work of this folder: its record stands, which the dispatch makes
 * before the agent starts. One that cannot be read counts as started, since its agent may run.
 */
export async function hasStarted($: EngineInterface, folder: string, name: string): Promise<boolean> {
  return (await readJson($, recordFile(folder, name), asHelper)).kind !== 'missing'
}

/** An id as Claude Code gives it, which names a file in `started/` and no other. */
const isAgentId = (agentId: string): boolean => /^[\w-]+$/.test(agentId)

/**
 * Which of orchestra's works, by which name and type, the agent of this id belongs to, as its spawn wrote it. `missing`
 * for any other agent and for one dispatched before the spawn was seen. Every place that asks which work an agent is of
 * asks here, since none of Claude Code's sources says so and the conversation's own work changes with a switch of works
 * in the folder or a clear.
 */
export async function findStarted($: EngineInterface, agentId: string): Promise<Found<Started>> {
  if (!isAgentId(agentId)) return { kind: 'missing' }
  return readJson($, startedFile(await findRoots($), agentId), asStarted)
}

/**
 * Where this conversation stands towards the folder for an agent that the conversation `dispatcher` sent out: as `look`
 * answers, but that after a clear, where `look` answers `stranger`, a folder whose file no longer names the dispatcher
 * counts as taken (`replaced`), and one whose file cannot be read as `unknown`. Such an agent keeps no reads and no
 * records in a work another conversation took.
 */
export async function lookFor($: EngineInterface, scope: Scope, dispatcher: string): Promise<Standing> {
  const standing = await look($, scope)
  if (standing.kind !== 'stranger') return standing
  const held = await readHeld($, scope)
  if (held.kind === 'unreadable') return { kind: 'unknown', file: held.file }
  if (held.kind === 'found' && held.value.conversation === dispatcher) return standing
  return { kind: 'replaced', by: held.kind === 'found' ? held.value : null }
}

/**
 * The statuses of `$.agent.list()` of an agent that has ended its turn, which a message may start again under the same id.
 * Claude Code lists a subagent as `idle` for minutes after its end, and one that waits for work of its own as `waiting`.
 */
const ended: readonly AgentStatus[] = ['idle', 'completed', 'failed', 'killed']

/** Whether `$.agent.list()` gives an agent with this status as one that has ended. */
export const hasEnded = (status: AgentStatus): boolean => ended.includes(status)

/**
 * Whether an agent runs, by Claude Code's own list, which names each agent at work from its first turn on, after a
 * compaction and after a `/clear` too. One the list does not name does not run, as an agent of an earlier process.
 */
export async function runs($: EngineInterface, { agentId = null }: Helper): Promise<boolean> {
  if (agentId === null) return false
  const listed = (await $.agent.list()).find(({ id }) => id === agentId)
  return listed !== undefined && !hasEnded(listed.status)
}

/** Orchestra's type that Claude Code's name of an agent's type gives, as `writer` for `orchestra:writer`, or `null`. */
export function ownTypeOf(type: unknown): AgentType | null {
  return jobs.map(typeOf).find((one) => type === `orchestra:${one}`) ?? null
}

/** Whether Claude Code's name of an agent's type is one of orchestra's three. */
export const isOwnType = (type: unknown): boolean => ownTypeOf(type) !== null

/** Whether a call may be one that sends somebody out to check a work without a plan, who bears no type of orchestra's. */
export const mayBeCheck = (type: unknown, name: unknown): boolean => plainTypes.includes(type) && typeof name === 'string' && isCheckName(name)

/** Whether an agent that Claude Code lists by this type can be orchestra's, as the entry of `started/` then says. */
export const canBeOwn = (type: unknown): boolean => isOwnType(type) || plainTypes.includes(type)

/**
 * Whether the agent of this id is orchestra's. The type decides where Claude Code lists the agent, so that a call of most
 * other agents reads no file, and an entry of `started/` where it does not or where the type is Claude Code's general one.
 */
export async function isOwnAgent($: EngineInterface, agentId: string): Promise<boolean> {
  const listed = (await $.agent.list()).find(({ id }) => id === agentId)
  if (listed !== undefined && !plainTypes.includes(listed.type)) return isOwnType(listed.type)
  return (await findStarted($, agentId)).kind !== 'missing'
}

/** An agent of orchestra's that runs: Claude Code's id of it, and its name, or its id where no index names it. */
interface Running {
  readonly agentId: string
  readonly name: string
}

/**
 * Each agent of orchestra's of this work that runs, by Claude Code's list, the index of `started/` and its record, with
 * every file among them that could not be read. One of orchestra's types that no index names, as one a pass let out
 * without an order, is taken by its listed type and named by its id. `folder` is the work's.
 */
export async function findRunning(
  $: EngineInterface,
  work: string,
  folder: string,
): Promise<{ readonly agents: readonly Running[]; readonly unreadable: readonly Unreadable[] }> {
  const agents: Running[] = []
  const unreadable: Unreadable[] = []
  for (const { id, type, status } of await $.agent.list()) {
    if (hasEnded(status)) continue
    const started = await findStarted($, id)
    if (started.kind === 'unreadable') unreadable.push(started.file)
    if (started.kind === 'missing' && isOwnType(type)) agents.push({ agentId: id, name: id })
    if (started.kind !== 'found' || started.value.work !== work) continue
    const record = await readJson($, recordFile(folder, started.value.name), asHelper)
    if (record.kind === 'unreadable') unreadable.push(record.file)
    if (record.kind === 'found') agents.push({ agentId: id, name: record.value.name })
  }
  return { agents, unreadable }
}

/** What stopping the agents of a work came to: who ended, who did not and why, and what could not be read. */
export interface Stopped {
  readonly ended: readonly Running[]
  /** `reason` is Claude Code's own words, and may be empty. */
  readonly unstopped: readonly { readonly name: string; readonly reason: string }[]
  readonly unreadable: readonly Unreadable[]
}

/**
 * Stops each agent of orchestra's of this work that runs, as `findRunning` finds them, with Claude Code's `TaskStop`. Its
 * tree stays as it is. `folder` is the work's.
 */
export async function stopRunning($: EngineInterface, work: string, folder: string): Promise<Stopped> {
  const { agents, unreadable } = await findRunning($, work, folder)
  const ended: Running[] = []
  const unstopped: { name: string; reason: string }[] = []
  for (const agent of agents) {
    const reason = await stopOne($, agent.agentId)
    if (reason === null) ended.push(agent)
    else unstopped.push({ name: agent.name, reason })
  }
  return { ended, unstopped, unreadable }
}

/**
 * Stops one agent or one command in the background with Claude Code's `TaskStop`, and gives why it did not stop, in
 * Claude Code's own words, which may be empty, or `null`. A call that rejects is that agent's alone, so the others are
 * still stopped.
 */
export async function stopOne($: EngineInterface, taskId: string): Promise<string | null> {
  try {
    const result = await $.tool.call({ tool: 'TaskStop', task_id: taskId })
    return result.deny ?? (result.isError === true ? (result.text ?? '') : null)
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

/** Whether an agent's record reads `dispatched` or `running`, as one that was not seen to end. */
export const isUnderWay = ({ state }: Helper): boolean => state === 'dispatched' || state === 'running'
