// Whether the person is away, and what they are told meanwhile.
import type { EngineInterface } from 'claude-code'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork, type Away, type Work } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { look } from './holder.ts'
import { changeJson, readJson } from './store.ts'

/** The record of the work this conversation holds and its path, or `null` where it holds none or it cannot be read. */
async function readWork(
  $: EngineInterface,
  scope: Scope,
): Promise<{ readonly path: string; readonly work: Work } | null> {
  const standing = await look($, scope)
  if (standing.kind !== 'holds') return null
  const path = workFile(workFolder(scope.place.roots, standing.held.work))
  const read = await readJson($, path, asWork)
  return read.kind === 'found' ? { path, work: read.value } : null
}

/**
 * Since when the person is away in the work this conversation holds, or `null`. It is read from the record each time, so
 * that a reload loses nothing, and a record that cannot be read says nothing of it.
 */
export async function readAway($: EngineInterface, scope: Scope): Promise<Away | null> {
  return (await readWork($, scope))?.work.away ?? null
}

/**
 * Notifies the person while they are away, each of the four kinds once in an absence, and never while their stop stands,
 * also where the session it stands in has just ended. One that Claude Code refused or did not send does not count
 * as sent, so that the next quiet end tries once more; for the week none does.
 */
export async function tellWhileAway(
  $: EngineInterface,
  scope: Scope,
  what: 'waits' | 'limit' | 'week' | 'ended',
  sentence: string,
): Promise<void> {
  const found = await readWork($, scope)
  const { away, sessions = [] } = found?.work ?? {}
  if (found === null || away === undefined || away.told?.includes(what) === true) return
  if ((sessions.at(-1)?.stoppedAt ?? null) !== null) return
  const sent = await $.tool
    .call({ tool: 'PushNotification', message: sentence, status: 'proactive' })
    .catch(() => null)
  if (sent === null || sent.deny !== undefined) return
  // Without Remote Control, or with the person at the keyboard, the call succeeds and nothing goes out (docs/platform.md, D32).
  if ((Object(sent.result) as { readonly pushSent?: unknown }).pushSent === false) return
  await changeJson($, scope, found.path, asWork, (old) =>
    old?.away === undefined ? null : { away: { ...old.away, told: [...(old.away.told ?? []), what] } },
  )
}
