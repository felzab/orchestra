// The agents of this conversation, as Claude Code itself lists them.
import type { AgentInfo, AgentStatus, EngineInterface } from 'claude-code'

import type { Check } from '../core/work.ts'

/** The agent of this id, or `undefined`: the list drops one some time after its end, and names none of an earlier process. */
export async function findAgent($: EngineInterface, agentId: string): Promise<AgentInfo | undefined> {
  return (await $.agent.list()).find(({ id }) => id === agentId)
}

/**
 * Whether an agent with this status has ended its turn, so that a message may start it again. Claude Code lists one as `idle`
 * for minutes after its end, and one that waits for work of its own as `waiting`.
 */
export const hasEnded = (status: AgentStatus): boolean => ['idle', 'completed', 'failed', 'killed'].includes(status)

/** The agents that are at work, or wait for work of their own. */
export async function findRunning($: EngineInterface): Promise<readonly AgentInfo[]> {
  return (await $.agent.list()).filter(({ status }) => !hasEnded(status))
}

/** Those of these checks whose agent is among them. */
export async function findChecking($: EngineInterface, checks: readonly Check[]): Promise<readonly Check[]> {
  const running = await findRunning($)
  return checks.filter(({ agentId }) => running.some(({ id }) => id === agentId))
}

/** Stops an agent or a command in the background by its id. It gives why it did not stop, which may be an empty text, or `null`. */
export async function stopOne($: EngineInterface, taskId: string): Promise<string | null> {
  try {
    const result = await $.tool.call({ tool: 'TaskStop', task_id: taskId })
    return result.deny ?? (result.isError === true ? (result.text ?? '') : null)
  } catch (error) {
    return String(error)
  }
}
