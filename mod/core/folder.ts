// What the look at a project's folder finds, before anything is made there.

/** Whether a folder has git, by the one function that every other asks. */
export type History =
  | {
      readonly git: 'yes'
      /** The main checkout, where the folder is a linked worktree of it, or `null` where the folder is the main one. */
      readonly mainCheckout: string | null
      /** The branch checked out, or `null` for none. */
      readonly branch: string | null
      /**
       * `null` for a repository that has none yet, for as long as `historyOf` asks Claude Code alone. Once it asks git, such
       * a repository is a `no`, and this is always a commit.
       */
      readonly commit: string | null
    }
  /** `outer` is the repository further up that ignores the folder, where one does. */
  | { readonly git: 'no'; readonly outer: string | null }
  /** The computer has no git. */
  | { readonly git: 'missing' }
  /** A repository stands there and git cannot read it, so nothing is set up. `refusal` holds git's own words. */
  | { readonly git: 'unreadable'; readonly refusal: string }

/** What `begin` says of a folder and `open` judges by. */
export interface FolderLook {
  readonly git: History['git']
  /** The number of its files and their bytes, where they were counted. */
  readonly files: number | null
  readonly bytes: number | null
  readonly notes: readonly FolderNote[]
}

/** How the whole folder is copied to a place that no service syncs, both `null` where that place is synced too. */
export interface WayOut {
  readonly copyTo: string | null
  /** The command for `sh`, which on Windows is Git Bash's, and there the one for PowerShell besides. */
  readonly copyCommand: { readonly sh: string; readonly powershell: string | null } | null
}

/** Which service syncs a folder, and whether the system itself says so or there is only a trace. */
export interface Synced {
  readonly isCertain: boolean
  readonly service: string
}

export type FolderNote =
  /** What setting up git takes. The first may be done, the second not. The figures are a lower bound with `isAtLeast`. */
  | {
      readonly kind: 'large' | 'tooLarge'
      readonly seconds: number
      /** What git needs, and the same again for each agent's tree. */
      readonly bytes: number
      readonly isAtLeast: boolean
    }
  | ({
      readonly kind: 'synced'
      /** The path of the record of a work of this folder that has not ended, or `null`. */
      readonly unfinishedWork: string | null
    } & Synced &
      WayOut)
  /** Such as the home folder. */
  | { readonly kind: 'refusedPlace'; readonly name: string }
  | { readonly kind: 'innerRepository'; readonly path: string }
  | { readonly kind: 'ignoredByOuter'; readonly outer: string }
  | { readonly kind: 'uncommitted'; readonly paths: readonly string[] }
