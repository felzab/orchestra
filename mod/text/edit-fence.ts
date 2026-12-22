// What is read where a tool that changes a file is refused, behind "Orchestra refused "Edit"." Each is one sentence.

export const editFenceTexts = {
  outside: (path: string): string =>
    `${path} lies outside this agent's own copy of the project, its scratch folder and the session's scratchpad`,
  /** `copy` is the same file in the worktree the session runs in. */
  mainCheckout: (path: string, copy: string): string =>
    `${path} lies in the project's main folder, while this session works in a copy of its own: change ${copy} instead`,
}
