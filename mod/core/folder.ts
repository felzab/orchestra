// What the look at a project's folder finds, before anything is made there.

/** Whether a folder has git, by the one function that every other asks. */
export type History =
  | {
      readonly git: 'yes'
      /** The main checkout, where the folder is a linked worktree of it, or `null` where the folder is the main one. */
      readonly mainCheckout: string | null
      /** The branch checked out, or `null` for none. */
      readonly branch: string | null
      /** The commit checked out. A repository that has none yet is a `no`. */
      readonly commit: string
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

/** From so many bytes on the first commit takes a minute or more, about one for each such part. */
export const largeFrom = 1_100_000_000
/** From here on it comes near the ten minutes after which a command of the program ends, so Git is not set up there. */
export const tooLargeFrom = 7_500_000_000

/** What `begin` says of a folder. */
export interface FolderLook {
  readonly git: History['git']
  /** Whether a repository without a commit stands there, beside a `no`. */
  readonly hasRepository: boolean
  readonly notes: readonly FolderNote[]
  /** How many bytes the files hold that the walk met, or `null` where there was no walk. It goes into no other project. */
  readonly size: number | null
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
  /** `name` holds the words behind "This folder is" and "I do not set up Git for", such as "your home folder". */
  | {
      readonly kind: 'refusedPlace'
      readonly name: string
      /** The repository whose top this place is, where the person opened a folder further down in it, or `null`. */
      readonly repository: string | null
    }
  | { readonly kind: 'innerRepository'; readonly paths: readonly string[] }
  | { readonly kind: 'ignoredByOuter'; readonly outer: string }
  | { readonly kind: 'uncommitted'; readonly paths: readonly string[] }
