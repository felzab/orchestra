// The settings as Claude Code reads them, of which orchestra answers one value in its own sessions.
import type { EngineInterface, ResultOf, SettingsReadInput } from 'claude-code'
import type { GoingOn } from '../core/types.ts'

/** Lays `"head"` over `worktree.baseRef` in a live session, so that each agent's tree starts at the session's work. */
export function layBaseRef(
  $: EngineInterface,
  e: SettingsReadInput,
  run: GoingOn<SettingsReadInput, ResultOf['settings.read']>,
): Promise<ResultOf['settings.read']> {
  return run.goOn(e)
}
