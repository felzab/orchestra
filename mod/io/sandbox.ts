// Claude Code's sandbox, in which the project's own commands run where the person has turned it on.
import type { EngineInterface } from 'claude-code'

/**
 * Whether the person's settings turn it on. Where they cannot be read this throws, so that no command runs outside the
 * sandbox because nobody could tell.
 */
export async function isSandboxed($: EngineInterface): Promise<boolean> {
  const sandbox = await $.settings.read({ key: 'sandbox' })
  return typeof sandbox === 'object' && sandbox !== null && 'enabled' in sandbox && sandbox.enabled === true
}
