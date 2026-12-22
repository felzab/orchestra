// The trees orchestra makes itself: where Claude Code can make none, and where a recorded one is gone.
import type { EngineInterface } from 'claude-code'
import type { Helper } from '../core/records.ts'
import type { AgentTree, Scope } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

/** Why git made no tree, in its own words. */
interface NoTree {
  readonly refusal: string
}

/**
 * Makes a tree for the agent of this id at the session's commit. It comes back noted in the log and set up, so its caller
 * calls neither `noteTree` nor `setUpTree` for it.
 */
export function makeTree($: EngineInterface, scope: Scope, agentId: string): Promise<AgentTree | NoTree>
export function makeTree(): Promise<AgentTree | NoTree> {
  return Promise.resolve({ refusal: notYetTexts.step })
}

/** Makes the agent's recorded tree anew at its path and on its branch. It too comes back noted in the log and set up. */
export function remakeTree($: EngineInterface, scope: Scope, agent: Helper): Promise<AgentTree | NoTree>
export function remakeTree(): Promise<AgentTree | NoTree> {
  return Promise.resolve({ refusal: notYetTexts.step })
}
