// Claude Code's sandbox, in which the project's own commands run where the person has turned it on.
import type { EngineInterface } from 'claude-code'

/** Whether the person's settings turn it on. */
export function isSandboxed($: EngineInterface): Promise<boolean>
export function isSandboxed(): Promise<boolean> {
  return Promise.resolve(false)
}
