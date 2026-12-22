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
  | {
      readonly git: 'no'
      /** The repository further up that ignores the folder, where one does. */
      readonly outer: string | null
      /** A repository stands there that has no commit yet, the person's own or one a set-up of orchestra's began. */
      readonly hasRepository: boolean
    }
  /** The computer has no git. */
  | { readonly git: 'missing' }
  /** A repository stands there and git cannot read it, so nothing is set up. `refusal` holds git's own words. */
  | { readonly git: 'unreadable'; readonly refusal: string }

/** What `begin` says of a folder and `open` judges by. */
export interface FolderLook {
  readonly git: History['git']
  readonly notes: readonly FolderNote[]
}

/** Where the whole folder is copied to. The program gives no command for it and copies nothing itself. */
export interface WayOut {
  /** A free name in the person's folder `Projects`, or `null` for a drive's root, which has no name. */
  readonly copyTo: string | null
}

/** Which service syncs a folder, and whether the system itself says so or there is only a trace. */
export interface Synced {
  readonly isCertain: boolean
  readonly service: string
}

type FolderNote =
  | ({ readonly kind: 'synced' } & Synced & WayOut)
  /** `name` holds the words that follow "This folder is", such as "your home folder". */
  | { readonly kind: 'refusedPlace'; readonly name: string }
  | { readonly kind: 'innerRepository'; readonly path: string }
  | { readonly kind: 'ignoredByOuter'; readonly outer: string }
  | { readonly kind: 'uncommitted'; readonly paths: readonly string[] }
