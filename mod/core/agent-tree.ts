// Where an agent's copy of the project stands and how it is named: by the agent's id, as Claude Code does it for its own.

/** The folder of the project in which the copies stand. As a line of an ignore file it keeps them out of the history. */
export const copiesFolder = '.claude/worktrees/'
/** `root` is the main checkout, under which the copies of a linked worktree lie too. */
export const copyOf = (root: string, agentId: string): string => `${root}/${copiesFolder}agent-${agentId}`
export const branchOf = (agentId: string): string => `worktree-agent-${agentId}`
