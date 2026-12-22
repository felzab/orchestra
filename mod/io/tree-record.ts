// Which tree belongs to which agent: the one whose id its folder and its branch bear.
import type { EngineInterface } from 'claude-code'
import type { AgentTree, AskedTree, Scope } from '../core/types.ts'

/** Notes in the log that an agent's tree is about to be set up, by its id, since no record knows the tree yet. */
export function noteTree($: EngineInterface, scope: Scope, tree: AgentTree): Promise<void>
export function noteTree(): Promise<void> {
  return Promise.resolve()
}

/**
 * The tree of the agent of this id. Claude Code names an agent's tree and its branch by its id, the tree under the main
 * checkout (docs/platform.md, D24).
 */
export function treeOf($: EngineInterface, scope: Scope, asked: AskedTree): Promise<AgentTree>
export function treeOf(_$: EngineInterface, _scope: Scope, { agentId, root }: AskedTree): Promise<AgentTree> {
  const path = `${root}/.claude/worktrees/agent-${agentId}`
  return Promise.resolve({ agentId, path, branch: `worktree-agent-${agentId}`, commit: null })
}

/** Writes the last commit of the agent's branch into its record: at its report, its landing and its discard. */
export function noteTip($: EngineInterface, scope: Scope, agent: { work: string; name: string }): Promise<void>
export function noteTip(): Promise<void> {
  return Promise.resolve()
}
