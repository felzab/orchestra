// How an agent's tree is named: by the agent's id, as Claude Code does it and orchestra after it.

/** The folder of the project in which the trees stand. */
export const treesFolder = '.claude/worktrees'
/** The line that keeps them out of the project's history. */
export const treesLine = `${treesFolder}/`
/** The tree of the agent of this id. `root` is the main checkout's. */
export const treeFolder = (root: string, agentId: string): string => `${root}/${treesFolder}/agent-${agentId}`
export const branchOf = (agentId: string): string => `worktree-agent-${agentId}`
