// The trace of a work. Its last line is the sign that a conversation is working, so no timer writes one.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { logFolder, workFile, workFolder } from '../core/paths.ts'
import { asWork, type Held, type LogFields, type LogKind } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Scope, Written } from '../core/types.ts'
import { look, readHeld } from './holder.ts'
import { appendLine, readJson } from './store.ts'

/**
 * Adds a line to the log of the work this conversation holds, with the time, its session and the conversation that holds
 * the folder filled in.
 * It writes nothing and answers `null` where the folder's file names another conversation or none, and where the work has
 * no session yet: a log alone would make a folder of the work's name that `open` then refuses. Between two sessions the
 * line bears the name of the last, but for `usage`, which is written of a session without an end alone. `about` names the
 * work the line is about, where a call judged one: where the conversation now holds another, it writes nothing and
 * answers `stopped`. `dispatcher` names the conversation that sent out the agent at whose end the line is written: after a
 * clear it is written where the folder's file still names that conversation, as the agent's record is.
 */
export async function logLine<K extends LogKind>(
  $: EngineInterface,
  scope: Scope,
  kind: K,
  fields: LogFields<K>,
  about: string | null = null,
  dispatcher: string | null = null,
): Promise<Written | null> {
  const held = await findHeld($, scope, dispatcher)
  if (held === null || 'kind' in held) return held
  // The line is owed to that work, so its loss is said.
  if (about !== null && held.work !== about) return { kind: 'stopped' }
  const folder = workFolder(scope.place.roots, held.work)
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'unreadable') return work
  // A work that moved to another folder is logged from there.
  if (work.kind === 'missing' || work.value.workspace !== scope.place.workspace) return null
  // What is used between two sessions was not used by the last.
  const last = kind === 'usage' ? undefined : work.value.sessions.at(-1)
  const session = findOpenSession(work.value) ?? last
  if (session === undefined) return null
  return lineInto($, scope, { folder, session: session.name, conversation: held.conversation }, kind, fields)
}

/**
 * Adds a line to the log in this work's folder, whichever work the conversation holds and whether or not this one has
 * ended, with the time filled in. Whoever writes about the work the conversation holds calls `logLine`, which finds the
 * folder, the session and the conversation itself.
 */
export async function lineInto<K extends LogKind>(
  $: EngineInterface,
  scope: Scope,
  {
    folder,
    session,
    conversation,
  }: { readonly folder: string; readonly session: string; readonly conversation: string },
  kind: K,
  fields: LogFields<K>,
): Promise<Written> {
  const at = timeAt(await $.clock.now())
  return appendLine($, scope, logFolder(folder), { at, kind, session, conversation, ...fields })
}

/**
 * What the folder's file names where this conversation holds the folder, or, after a clear, where it names `dispatcher`;
 * `null` where neither, and why where the file cannot be read.
 */
async function findHeld($: EngineInterface, scope: Scope, dispatcher: string | null): Promise<Held | Written | null> {
  const standing = await look($, scope)
  if (standing.kind === 'unknown') return { kind: 'unreadable', file: standing.file }
  if (standing.kind === 'holds') return standing.held
  if (standing.kind !== 'stranger' || dispatcher === null) return null
  const held = await readHeld($, scope)
  if (held.kind === 'unreadable') return held
  return held.kind === 'found' && held.value.conversation === dispatcher ? held.value : null
}
