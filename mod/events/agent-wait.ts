// The limit on how long an agent waits for one command, and the end of a command that Claude Code moved to the background.
//
// A command of an agent's gets two minutes at most, however long it asked to wait for it: what the agent said so far is
// kept for five minutes from its last request, and behind that it pays for its whole conversation again. Nothing is cut
// short: Claude Code moves a command that reaches its `timeout` to the background and lets it run on there
// (https://code.claude.com/docs/en/tools-reference, "Timeout and output limits"), and its result reaches the agent once it
// ends. Where a call has to go on as it was made (`mustStayAsMade`), an agent waits as long as it asked to.
//
// A command that Claude Code moved to the background is an agent's to wait for, and is stopped as the agent files
// its report: it would hold the agent as at work, so that its work could be neither judged nor given up.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { stopOne } from '../io/agents.ts'

/** How long an agent waits for a command. */
const longestWait = 120_000

/** The call of an agent that would wait longer, with that limit, or `null` for a call that is left as it is. */
export function limitWait<E extends ToolCallInput>(e: E): E | null {
  const { timeout, run_in_background: runsBehind } = e as Partial<Record<string, unknown>>
  return Number(timeout) > longestWait && runsBehind !== true ? { ...e, timeout: longestWait } : null
}

/**
 * By agent, the tasks of its commands that Claude Code moved to the background, and how many of its present round were
 * stopped. It is kept in memory, since a reload of the mod costs no more than that one of them runs on, as without this.
 */
const moved = new Map<string, { running: string[]; stopped: number }>()

/**
 * Notes a command of the agent's that Claude Code moved to the background: at its `timeout`, or after three minutes in a
 * conversation somebody sits at. One started there on purpose bears no `timedOutAfterMs`.
 */
export function noteMoved(agentId: string, { result }: ToolCallResult): void {
  const { timedOutAfterMs, backgroundTaskId } = (result ?? {}) as Partial<Record<string, unknown>>
  if (typeof timedOutAfterMs !== 'number' || typeof backgroundTaskId !== 'string') return
  const noted = moved.get(agentId) ?? { running: [], stopped: 0 }
  noted.running.push(backgroundTaskId)
  moved.set(agentId, noted)
}

/**
 * Stops each command noted for the agent that still runs, and gives how many they were. It is asked as the agent files its
 * report: stopped only at its end, the notice of the stop would start the agent once more.
 */
export async function stopMoved($: EngineInterface, agentId: string): Promise<number> {
  const noted = moved.get(agentId)
  if (noted === undefined) return 0
  const { running } = noted
  noted.running = []
  // Claude Code refuses the stop of a command that has ended.
  const count = (await Promise.all(running.map((id) => stopOne($, id)))).filter((reason) => reason === null).length
  noted.stopped += count
  return count
}

/** Stops what still runs at the agent's end, and gives how many commands of its round were stopped. */
export async function endMoved($: EngineInterface, agentId: string): Promise<number> {
  await stopMoved($, agentId)
  const { stopped = 0 } = moved.get(agentId) ?? {}
  moved.delete(agentId)
  return stopped
}
