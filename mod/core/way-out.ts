// The way out of a folder that a service syncs: a copy of it in the person's `Projects`.
import type { WayOut } from './folder.ts'

interface Leaving {
  /** The folder to leave. */
  readonly folder: string
  /** The person's folder `Projects`. */
  readonly projects: string
  /** The names that are taken in `Projects`. */
  readonly taken: readonly string[]
}

/** Where the folder is copied to. */
export function wayOut(leaving: Leaving): WayOut
export function wayOut(): WayOut {
  return { copyTo: null }
}
