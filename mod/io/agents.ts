// An agent's name, and whether it runs. Whatever needs either asks here, so that each is decided in one place.
import type { AgentStatus, EngineInterface } from 'claude-code'
import type { Job } from '../core/jobs.ts'
import { briefsFolder } from '../core/paths.ts'
import type { Helper } from '../core/records.ts'
import type { Unreadable } from '../core/types.ts'
import { reach } from './store.ts'

/** The next free name, or why the folder of orders could not be read, since a name is never given twice. */
export type NameFound =
  { readonly kind: 'name'; readonly name: string } | { readonly kind: 'unreadable'; readonly file: Unreadable }

/**
 * The name of the next agent of an item and a job: `<item>-<JOB>`, as `S7-REVIEW-CODE`, then `-2`, `-3` and on. The
 * orders in `briefs/` decide it, since one that was never dispatched has no record and still holds its name. `folder` is
 * the work's. The name is free when it is read and is not kept for the caller: whoever writes the order with it takes it,
 * and asks again where another order has taken it meanwhile.
 */
export async function nextName($: EngineInterface, folder: string, item: string, job: Job): Promise<NameFound> {
  const base = `${item}-${job.toUpperCase()}`
  const listed = await reach($, briefsFolder(folder), $.fs.list(briefsFolder(folder)))
  if (listed.kind === 'unreadable') return listed
  const numbers = (listed.kind === 'found' ? listed.value : []).flatMap(({ name }) => {
    if (name === `${base}.md`) return [1]
    const number = name.startsWith(`${base}-`) ? /^([1-9]\d*)\.md$/.exec(name.slice(base.length + 1))?.[1] : undefined
    return number === undefined ? [] : [Number(number)]
  })
  const last = Math.max(0, ...numbers)
  return { kind: 'name', name: last === 0 ? base : `${base}-${String(last + 1)}` }
}

/** The statuses of `$.agent.list()` of an agent that has ended. A message may start it again, under the same id. */
const ended: readonly AgentStatus[] = ['completed', 'failed', 'killed']

/**
 * Whether an agent runs. The list of Claude Code's agents decides where it names the agent, by its id once the record
 * holds one and by its name before. Where it does not, as after the agent's task was dropped or in a new process, the
 * agent runs only where this conversation started it in this process and its record says it was not seen to end.
 * `work` is the name of the record's work.
 */
export async function runs($: EngineInterface, work: string, record: Helper): Promise<boolean> {
  const { agentId = null, name } = record
  const listed = (await $.agent.list()).find((agent) => (agentId === null ? agent.name === name : agent.id === agentId))
  if (listed !== undefined) return !ended.includes(listed.status)
  const { value: isOurs = false } = await $.state.get({
    plugin: 'orchestra',
    key: 'startedAgents',
    id: `${work}/${name}`,
  })
  return isOurs && (record.state === 'dispatched' || record.state === 'running')
}

/**
 * Notes that this conversation has started the agent, for `runs`. Called where the dispatch goes out. Each agent has a
 * value of its own, so two dispatches at once never write over each other's.
 */
export async function noteStarted($: EngineInterface, work: string, name: string): Promise<void> {
  await $.state.set({ plugin: 'orchestra', key: 'startedAgents', id: `${work}/${name}` }, true)
}
