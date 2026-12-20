// The one list of places an agent may change with `Edit`, `Write` and `NotebookEdit`. Its order names them, and the fences
// that refuse a change elsewhere hold the same list.
import type { SessionInfo } from 'claude-code'
import type { AgentType } from './jobs.ts'

export type AdmittedPlace =
  /**
   * `null` for a tree the dispatch has not made yet, as when the agent's order is written. Such a tree admits no path by
   * itself: a fence builds its list from the tree's real path.
   */
  | { readonly kind: 'tree'; readonly path: string | null }
  | { readonly kind: 'scratch' | 'scratchpad'; readonly path: string }

/** What the list is made from. */
export interface PlacesFor {
  readonly type: AgentType
  /** `null` where the agent gets no tree, and a `path` of `null` before the dispatch has made it. */
  readonly tree: { readonly path: string | null } | null
  readonly scratch: string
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
  places.push({ kind: 'scratch', path: scratch })
  const { scratchpadDir, platform } = session
  // An empty or relative value names no folder, and a fence would read it as the folder the agent works in.
  const isAbsolute = (platform === 'windows' ? /^[A-Za-z]:[\\/]/ : /^\//).test(scratchpadDir ?? '')
  if (scratchpadDir !== undefined && isAbsolute) places.push({ kind: 'scratchpad', path: scratchpadDir })
  return places
}
