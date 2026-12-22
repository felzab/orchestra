// The settings as Claude Code reads them, of which orchestra answers one value in its own sessions.
import type { EngineInterface, ResultOf, SettingsReadInput } from 'claude-code'
import type { GoingOn } from '../core/types.ts'
import { findLiveSession } from './dispatch.ts'
import { makeScope } from './session.ts'

/**
 * Lays `"head"` over `worktree.baseRef` in a live session, so that each agent's tree starts at the session's work. A read
 * of one source is left alone, since another plugin may write what it read back into that file. Claude Code reads its
 * settings once as a conversation starts and keeps the answer, and it does so before `session.start`. So the state, which
 * names no work by then, is not asked here, and a conversation that opens its session later goes on without the value:
 * `answerIsolate` sees that by the event's `base`.
 */
export async function layBaseRef(
  $: EngineInterface,
  e: SettingsReadInput,
  run: GoingOn<SettingsReadInput, ResultOf['settings.read']>,
): Promise<ResultOf['settings.read']> {
  const read = await run.goOn(e)
  if (e.source !== undefined || read.value === undefined) return read
  const scope = await makeScope($, run)
  run.know(scope)
  if ((await findLiveSession($, scope)) === null) return read
  const { worktree } = read.value
  // A settings file may hold anything there.
  const own = typeof worktree === 'object' ? worktree : {}
  return { value: { ...read.value, worktree: { ...own, baseRef: 'head' } } }
}
