// The one list of places an agent may change. Its order names them, both fences refuse a change elsewhere, and the check of
// a tool call allows a write in its scratch folder by it.
import type { SessionInfo } from 'claude-code'
import type { AgentType } from './jobs.ts'
import { isAbsoluteOn } from './paths.ts'

export type AdmittedPlace =
  /** `null` for a tree the dispatch has not made yet, as when the agent's order is written, where every caller passes it. */
  | { readonly kind: 'tree'; readonly path: string | null }
  | { readonly kind: 'scratch' | 'scratchpad'; readonly path: string }

/** What the list is made from. */
export interface PlacesFor {
  readonly type: AgentType
  /** `null` where the agent gets no tree, and a `path` of `null` before the dispatch has made it. */
  readonly tree: { readonly path: string | null } | null
  /** `null` where the agent has none it may write in. */
  readonly scratch: string | null
  /** What `$.session.info()` gives. */
  readonly session: Pick<SessionInfo, 'scratchpadDir' | 'platform'>
}

/**
 * The agent's own tree, its scratch folder and the session's scratchpad, each where it has one. A reviewer holds no tool
 * that writes, so it has none. The whole temporary folder is never on the list, since it holds other sessions'
 * scratchpads and other programs' files.
 */
export function admittedPlaces({ type, tree, scratch, session }: PlacesFor): AdmittedPlace[] {
  if (type === 'reviewer') return []
  const places: AdmittedPlace[] = tree === null ? [] : [{ kind: 'tree', path: tree.path }]
  if (scratch !== null) places.push({ kind: 'scratch', path: scratch })
  const { scratchpadDir, platform } = session
  // An empty or relative value names no folder: read from the agent's own, it would name the folder the agent works in.
  if (scratchpadDir !== undefined && isAbsoluteOn(platform, scratchpadDir))
    places.push({ kind: 'scratchpad', path: scratchpadDir })
  return places
}

/** Whether a path is the folder or lies in it, both spelled as `spellPath` does. */
export const liesIn = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder}/`)
