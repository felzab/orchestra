// Where an agent of orchestra's reads and writes outside its tree: the one answer for the verdict on a tool call and for
// both fences.
import type { EngineInterface } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import type { AgentType } from '../core/jobs.ts'
import { scratchFolder, sessionCacheFolder, workFolder } from '../core/paths.ts'
import { admittedPlaces, type AdmittedPlace } from '../core/places.ts'
import type { Scope } from '../core/types.ts'
import { dispatchSteps } from '../text/dispatch.ts'
import { findStarted, isOwnType, lookFor, ownTypeOf } from './agents.ts'
import { spellPath } from './workspace.ts'

export interface OwnPlaces {
  readonly type: AgentType
  readonly name: string
  readonly work: string
  /** Its session's folder under the cache root, spelled as `spellPath` does, or `null` where its look is refused. */
  readonly session: string | null
  /** The other folders it reads, as orchestra puts them together: whoever compares a path spells them. */
  readonly reads: readonly string[]
  /** The places it may change, each spelled. */
  readonly changes: readonly AdmittedPlace[]
}

/**
 * The places of the agent of this id, or `null` for one that is not orchestra's, one no entry of `started/` names, and one
 * whose work another conversation has taken, after a clear too. Where that entry cannot be read it throws: Claude Code
 * then asks, and the person is told once which file keeps the agent's reads shut.
 */
export async function placesOf($: EngineInterface, scope: Scope, agentId: string): Promise<OwnPlaces | null> {
  // The list's type decides where it names the agent, and the record of its spawn where it does not.
  const listed = (await $.agent.list()).find(({ id }) => id === agentId)
  if (listed !== undefined && !isOwnType(listed.type)) return null
  const started = await findStarted($, agentId)
  if (started.kind === 'unreadable') throw new StepFailed(dispatchSteps.started, new Error(started.file.cause))
  if (started.kind !== 'found') return null
  const { work, name } = started.value
  const type = ownTypeOf(listed?.type ?? started.value.type)
  if (type === null) return null
  const standing = await lookFor($, scope, started.value.conversation)
  if (standing.kind === 'replaced' || standing.kind === 'unknown') return null
  const { roots } = scope.place
  // The scratch folder is put together below the session folder's spelling, and not spelled through links of its own, so
  // that a link at `scratch/` or at the scratch folder leads no write elsewhere: Claude Code's own allow, too, applies only
  // where both the asked path and the file it resolves to match (permissions, "Symlinks"). A name that holds `..` admits
  // nothing, since no spelled path holds one.
  const session = await spellPath($, sessionCacheFolder(roots, work, started.value.session)).catch(() => null)
  const changes =
    session === null
      ? []
      : admittedPlaces({ type, tree: null, scratch: scratchFolder(session, name), session: await $.session.info() })
  const pages = ['guide', 'jobs', 'checklists'].map((folder) => `${$.plugin.root}/${folder}`)
  return { type, name, work, session, reads: [workFolder(roots, work), ...pages], changes }
}
