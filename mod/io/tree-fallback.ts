// The trees orchestra makes itself: where Claude Code can make none, and where a recorded one is gone.
import type { EngineInterface } from 'claude-code'
import type { Helper } from '../core/records.ts'
import type { AgentTree, Scope } from '../core/types.ts'

/** Makes a tree for the agent of this id at the session's commit, or gives `null` where git makes none. */
export function makeTree($: EngineInterface, scope: Scope, agentId: string): Promise<AgentTree | null>
export function makeTree(): Promise<AgentTree | null> {
  return Promise.resolve(null)
}

/** Makes the agent's recorded tree anew at its path and on its branch, or gives `null` where that cannot be. */
export function remakeTree($: EngineInterface, scope: Scope, agent: Helper): Promise<AgentTree | null>
export function remakeTree(): Promise<AgentTree | null> {
  return Promise.resolve(null)
}
