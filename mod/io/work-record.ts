// The record of a work, by the work's name: what it holds, and a session in it changed.
import type { EngineInterface } from 'claude-code'
import { findOpenSession, withSession } from '../core/holder.ts'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork, type Session, type Work } from '../core/records.ts'
import type { Scope, Unreadable, Written } from '../core/types.ts'
import { changeJson, reach, readJson } from './store.ts'

export type WorkRecord =
  /** `folder` is the work's own, and `session` its open one. */
  | { readonly kind: 'found'; readonly folder: string; readonly work: Work; readonly session: Session | null }
  | { readonly kind: 'missing' }
  /** It names another folder than the one the call is made in, as after the project was moved. The work goes on there. */
  | { readonly kind: 'moved'; readonly work: Work }
  | { readonly kind: 'unreadable'; readonly file: Unreadable }

export async function readRecord($: EngineInterface, { place }: Scope, name: string): Promise<WorkRecord> {
  const folder = workFolder(place.roots, name)
  const read = await readJson($, workFile(folder), asWork)
  if (read.kind !== 'found') return read
  const work = read.value
  return work.workspace === place.workspace ? { kind: 'found', folder, work, session: findOpenSession(work) } : { kind: 'moved', work }
}

/**
 * Those of the works whose folder is gone and may be this one, renamed or moved: it lay beside this one or had its name. A
 * work belongs to a path, so none of them waits here until its files name this one (docs/state.md).
 */
export async function findLost($: EngineInterface, { place }: Scope, works: readonly Work[]): Promise<readonly Work[]> {
  const split = (path: string): readonly [string, string] => [path.slice(0, path.lastIndexOf('/')), path.slice(path.lastIndexOf('/'))]
  const [parent, name] = split(place.workspace)
  const near = works.filter(({ end, workspace }) => {
    const [above, last] = split(workspace)
    return end === null && workspace !== place.workspace && (above === parent || last === name)
  })
  const isGone = async ({ workspace }: Work): Promise<boolean> => {
    const there = await reach($, workspace, $.fs.exists(workspace))
    return there.kind === 'missing' || (there.kind === 'found' && !there.value)
  }
  const gone = await Promise.all(near.map(isGone))
  return near.filter((_work, index) => gone[index])
}

/**
 * Writes the fields that `change` gives into one session of the work in this folder, and leaves the record where it gives
 * `null`. `name` is the session's, or `null` for the one that is open. `ofWork` gives what changes with it in the work
 * itself. Each is called with the record as it stands then, and anew at each try, so it answers from that alone.
 */
export function changeSession(
  $: EngineInterface,
  scope: Scope,
  folder: string,
  name: string | null,
  change: (session: Session, work: Work) => Partial<Session> | null,
  ofWork: (work: Work) => Partial<Work> = () => ({}),
): Promise<Written> {
  return changeJson($, scope, workFile(folder), asWork, (old) => {
    const changed = old === null ? null : withSession(old, name, change)
    return old === null || changed === null ? null : { ...changed, ...ofWork(old) }
  })
}
