// The trace of a work. Its last line is the sign that a conversation is working, so no timer writes one.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { logFolder, workFile, workFolder } from '../core/paths.ts'
import { asWork, type LogKind } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { JsonObject, Scope, Written } from '../core/types.ts'
import { look } from './holder.ts'
import { appendLine, readJson } from './store.ts'

/**
 * Adds a line to the log of the work this conversation holds, with the time, its session and the conversation filled in.
 * It writes nothing and answers `null` where the folder's file names another conversation or none, and where the work has
 * no session yet: a log alone would make a folder of the work's name that `open` then refuses. Between two sessions the
 * line bears the name of the last.
 */
export async function logLine(
  $: EngineInterface,
  scope: Scope,
  kind: LogKind,
  fields: JsonObject,
): Promise<Written | null> {
  const standing = await look($, scope)
  if (standing.kind === 'unknown') return { kind: 'unreadable', file: standing.file }
  if (standing.kind !== 'holds') return null
  const folder = workFolder(scope.place.roots, standing.held.work)
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'unreadable') return work
  const session = work.kind === 'found' ? (findOpenSession(work.value) ?? work.value.sessions.at(-1)) : undefined
  if (session === undefined) return null
  const at = timeAt(await $.clock.now())
  const line = { at, kind, session: session.name, conversation: scope.place.conversation, ...fields }
  return appendLine($, scope, logFolder(folder), line)
}
