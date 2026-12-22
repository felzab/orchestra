// What the look at a project's folder finds, before anything is made there.

/** Whether a folder has git, by the one function that every other asks. */
export type History =
  | {
      readonly git: 'yes'
      /** The main checkout, where the folder is a linked worktree of it, or `null` where the folder is the main one. */
      readonly mainCheckout: string | null
      /** The branch checked out, or `null` for none. */
      readonly branch: string | null
      /** `null` for a repository that has none yet. */
      readonly commit: string | null
    }
  /** `outer` is the repository further up that ignores the folder, where one does. */
  | { readonly git: 'no'; readonly outer: string | null }
  /** The computer has no git. */
  | { readonly git: 'missing' }
  /** A repository stands there and git cannot read it, so nothing is set up. `refusal` holds git's own words. */
  | { readonly git: 'unreadable'; readonly refusal: string }
