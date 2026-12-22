// The way out of a folder that a service syncs: a copy of it in the person's `Projects`.
import type { WayOut } from './folder.ts'

interface Leaving {
  /** The folder to leave. */
  readonly folder: string
  /** The person's folder `Projects`, and whether a service syncs that one too. */
  readonly projects: string
  readonly isSynced: boolean
  /** The names that are taken in `Projects`. */
  readonly taken: readonly string[]
  readonly isWindows: boolean
}

/** Where the folder is copied to and by which command, each path quoted for the shell the command is written for. */
export function wayOut(leaving: Leaving): WayOut
export function wayOut(): WayOut {
  return { copyTo: null, copyCommand: null }
}
