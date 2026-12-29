// An agent's name, which work it belongs to, and whether it runs. Whatever needs one of them asks here, so that each is
// decided in one place.
import type { AgentStatus, EngineInterface } from 'claude-code'
import { checkType } from '../core/model.ts'
import { agentsFolder, briefsFolder, startedFile, workFolder } from '../core/paths.ts'
import { asHelper, asStarted, type Held, type Helper, type Started, type Work } from '../core/records.ts'
import { freeCheckName, isCheckName } from '../core/check.ts'
import { messageOf } from '../core/fault.ts'
import type { Found, Scope, Unreadable } from '../core/types.ts'
import { readHeld, type Standing } from './holder.ts'
import { findRoots, reach, readJson } from './store.ts'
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
 * Whether an agent that the conversation `dispatcher` sent out still works for whoever holds the folder: for the
 * conversation that sent it, or for this one, which went on with the work. It runs on in this process after a `/clear`, a
 * `/resume` and a `/branch`, so the conversation it reports to need be neither.
 */
export const worksFor = (held: Held, { place }: Scope, dispatcher: string): boolean =>
  held.conversation === dispatcher || held.conversation === place.conversation

/**
 * How the folder stands for an agent that the conversation `dispatcher` sent out. Where it is `replaced` or `unknown` the
 * agent keeps no reads and no records in the work.
 */
export async function lookFor(
  $: EngineInterface,
  scope: Scope,
  dispatcher: string,
): Promise<Exclude<Standing, { readonly kind: 'stranger' }>> {
  const held = await readHeld($, scope)
  if (held.kind === 'unreadable') return { kind: 'unknown', file: held.file }
  if (held.kind === 'missing') return { kind: 'replaced', by: null }
  return worksFor(held.value, scope, dispatcher) ? { kind: 'holds', held: held.value } : { kind: 'replaced', by: held.value }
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

/** An agent of orchestra's that runs: Claude Code's id of it, its name, and the conversation that sent it out. */
interface Running {
  readonly agentId: string
  readonly name: string
  readonly dispatcher: string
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
    if (record.kind === 'found') agents.push({ agentId: id, name: record.value.name, dispatcher: started.value.conversation })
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
 * Stops each agent of orchestra's of this work that runs, as `findRunning` finds them, with Claude Code's `TaskStop`, or
 * those alone that `isMeant` takes. Its tree stays as it is. `folder` is the work's.
 */
export async function stopRunning(
  $: EngineInterface,
  work: string,
  folder: string,
  isMeant: (agent: Running) => boolean = () => true,
): Promise<Stopped> {
  const { agents, unreadable } = await findRunning($, work, folder)
  const ended: Running[] = []
  const unstopped: { name: string; reason: string }[] = []
  for (const agent of agents.filter(isMeant)) {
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
