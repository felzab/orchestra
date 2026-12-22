// The way out of a folder that a service syncs: a copy of it in the person's `Projects`.
import type { WayOut } from './folder.ts'

interface Leaving {
  /** The folder to leave. */
  readonly folder: string
  /** The person's folder `Projects`. */
  readonly projects: string
  /** The names that are taken in `Projects`, those of files too. */
  readonly taken: readonly string[]
}

/** Where the folder is copied to, or `null` for a drive's root, which has no name. */
export function wayOut({ folder, projects, taken }: Leaving): WayOut {
  const name = folder.slice(folder.lastIndexOf('/') + 1)
  if (name === '') return { copyTo: null }
  // Windows and macOS do not tell upper from lower case, and a copy would run into the folder that is there.
  const used = new Set(taken.map((one) => one.toLowerCase()))
  let free = name
  for (let number = 2; used.has(free.toLowerCase()); number += 1) free = `${name}-${String(number)}`
  return { copyTo: `${projects}/${free}` }
}
