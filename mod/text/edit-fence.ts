// What is read where a change outside its places is refused, behind "Orchestra refused "Edit"." Each is one sentence.

export const editFenceTexts = {
  /** For an agent. `places` are those it may change now, as `changes` of `placesOf` gives them. */
  outside: (path: string, places: readonly { readonly path: string }[]): string =>
    places.length === 0
      ? `${path} cannot be changed, since this agent may change no file now`
      : `${path} is in none of the places this agent may change now: ${places.map((place) => place.path).join(', ')}`,
  /** For an agent with a copy of the project, where `copy` is the same file or folder in it. */
  original: (path: string, copy: string): string =>
    `${path} belongs to the project's own folder, and this agent works in a copy of the project: change ${copy} instead`,
  /** `copy` is the same file in the worktree the session runs in. */
  mainCheckout: (path: string, copy: string): string =>
    `${path} belongs to the project's main folder, but this session works in a separate copy of the whole project, a Git worktree: change ${copy} instead`,
}

/** What the fence was doing where it breaks, for the record of the fault. */
export const editFenceSteps = {
  listWorktrees: "list the project's worktrees",
}
