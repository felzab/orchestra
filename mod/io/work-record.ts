// The record of a work, by the work's name: what it holds, and a session in it changed.
import type { EngineInterface } from 'claude-code'
import { findOpenSession, withSession } from '../core/holder.ts'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork, type Session, type Work } from '../core/records.ts'
import type { Scope, Unreadable, Written } from '../core/types.ts'
import { changeJson, readJson } from './store.ts'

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
