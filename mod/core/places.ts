// The one list of places an agent may change. Both fences refuse a change elsewhere, and the check of a tool call allows a
// write in its scratch folder by it.
import type { SessionInfo } from 'claude-code'
import { isAbsoluteOn } from './paths.ts'

export interface AdmittedPlace {
  readonly kind: 'tree' | 'scratch' | 'scratchpad'
  readonly path: string
}

/** What the list is made from. */
export interface PlacesFor {
  /** The agent's own copy, or `null` where it has none. */
  readonly tree: string | null
  /** `null` where the agent has none it may write in. */
  readonly scratch: string | null
  /** What `$.session.info()` gives. */
  readonly session: Pick<SessionInfo, 'scratchpadDir' | 'platform'>
}

/**
 * The agent's own tree, its scratch folder and the session's scratchpad, each where it has one. The whole temporary folder
 * is never on the list, since it holds other sessions' scratchpads and other programs' files.
 */
export function admittedPlaces({ tree, scratch, session }: PlacesFor): AdmittedPlace[] {
  const places: AdmittedPlace[] = tree === null ? [] : [{ kind: 'tree', path: tree }]
  if (scratch !== null) places.push({ kind: 'scratch', path: scratch })
  const { scratchpadDir, platform } = session
  // An empty or relative value names no folder: read from the agent's own, it would name the folder the agent works in.
  if (scratchpadDir !== undefined && isAbsoluteOn(platform, scratchpadDir))
    places.push({ kind: 'scratchpad', path: scratchpadDir })
  return places
}

/** Whether a path is the folder or lies in it, both spelled as `spellPath` does. */
export const liesIn = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder}/`)
