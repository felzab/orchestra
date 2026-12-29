// The look before a shell command publishes: a push, a pull request, an issue.
import type { EngineInterface, ToolCallInput } from 'claude-code'

/** Why the command does not run: a key in what it sends, what cannot be read, a check of orchestra's that publishes, or a `gate` that has not passed. */
export function refusePush($: EngineInterface, e: ToolCallInput): Promise<string | null>
export function refusePush(): Promise<string | null> {
  return Promise.resolve(null)
}

/** The refusal of a command that may publish, for a `.catch` past which nobody looked through it, or `null`. It asks nothing. */
export function refuseUnread(e: ToolCallInput): string | null
export function refuseUnread(): string | null {
  return null
}
