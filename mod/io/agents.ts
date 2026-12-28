// An agent's name, which work it belongs to, and whether it runs. Whatever needs one of them asks here, so that each is
// decided in one place.
import type { AgentStatus, EngineInterface } from 'claude-code'
import { checkType } from '../core/model.ts'
import { succeedsIn } from '../core/order.ts'
import { agentsFolder, briefFile, briefsFolder, startedFile, workFolder } from '../core/paths.ts'
import { asHelper, asStarted, type Helper, type Started, type Work } from '../core/records.ts'
import { freeCheckName, isCheckName } from '../core/check.ts'
import { messageOf } from '../core/fault.ts'
import type { Found, Gathered, Scope, Unreadable } from '../core/types.ts'
import { look, readHeld, type Standing } from './holder.ts'
import { findRoots, reach, readJson, readText } from './store.ts'
import { findAllWorks } from './works.ts'

/**
 * The name of the next agent that checks the work of `folder`. `names` are those the work has. Those of the other works of
 * this conversation count too: Claude Code refuses a message to a name that two of its agents had.
 */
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

/** An order in a work's `briefs/`: its agent's name, its text, and the agent whose work it takes up, or `null`. */
export interface Filed {
  readonly name: string
  readonly text: string
  readonly succeeds: string | null
}

/**
 * Each order in the work's folder `folder`, the oldest first as the numbers of the names count (`CHECK-10` after
 * `CHECK-2`), with each file that could not be read, the folder itself among them. The first block of an order names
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
        ? [{ name, text: text.value, succeeds: succeedsIn(text.value) }]
        : [],
    ),
    unreadable: read.flatMap(({ text }) => (text.kind === 'unreadable' ? [text.file] : [])),
  }
}

/** A name an agent can have, which names a file in `briefs/` and in `agents/` and no other. */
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

type Listed = Awaited<ReturnType<EngineInterface['agent']['list']>>[number]

/** The agent of this id as Claude Code lists it, which drops one soon after its end. */
export async function findListed($: EngineInterface, agentId: string): Promise<Listed | undefined> {
  return (await $.agent.list()).find(({ id }) => id === agentId)
}

/**
 * Whether an agent runs, by Claude Code's own list, which names each agent at work from its first turn on, after a
 * compaction and after a `/clear` too. One the list does not name does not run, as an agent of an earlier process.
 */
export async function runs($: EngineInterface, { agentId = null }: Pick<Helper, 'agentId'>): Promise<boolean> {
  if (agentId === null) return false
  const listed = await findListed($, agentId)
  return listed !== undefined && !hasEnded(listed.status)
}

/** Whether an agent that Claude Code names by this type, or by none, can be one that checks, as an entry of `started/` then says. */
export const canBeOwn = (type: unknown): boolean => type === checkType || type === undefined || type === ''

/** Whether a call may be one that sends somebody out to check the work. */
export const mayBeCheck = (type: unknown, name: unknown): boolean => canBeOwn(type) && typeof name === 'string' && isCheckName(name)

/** Whether the agent of this id is orchestra's. By the type Claude Code lists, a call of most other agents reads no file. */
export async function isOwnAgent($: EngineInterface, agentId: string): Promise<boolean> {
  const listed = await findListed($, agentId)
  if (listed !== undefined && !canBeOwn(listed.type)) return false
  return (await findStarted($, agentId)).kind !== 'missing'
}

/** An agent of orchestra's that runs: Claude Code's id of it, and its name. */
interface Running {
  readonly agentId: string
  readonly name: string
}

/**
 * Each agent of orchestra's of this work that runs, by Claude Code's list, the index of `started/` and its record, with
 * every file among them that could not be read. `folder` is the work's.
 */
export async function findRunning(
  $: EngineInterface,
  work: string,
  folder: string,
): Promise<{ readonly agents: readonly Running[]; readonly unreadable: readonly Unreadable[] }> {
  const agents: Running[] = []
  const unreadable: Unreadable[] = []
  for (const { id, status } of await $.agent.list()) {
    if (hasEnded(status)) continue
    const started = await findStarted($, id)
    if (started.kind === 'unreadable') unreadable.push(started.file)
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
    return messageOf(error)
  }
}

/** Whether an agent's record reads `dispatched` or `running`, as one that was not seen to end. */
export const isUnderWay = ({ state }: Helper): boolean => state === 'dispatched' || state === 'running'
