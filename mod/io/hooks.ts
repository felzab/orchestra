// The project's own commit hooks, which Claude Code switches off for a git that a mod starts.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { git, type GitResult } from './git.ts'

/** The most `$.process.run` takes, in milliseconds. Its own default of 30 seconds would end a hook that runs the tests. */
const hookLimit = 600_000

/** `git` for a commit or a merge in a project that had git, with the project's hooks in force. It has ten minutes. */
export function gitWithHooks(
  $: EngineInterface,
  folder: string,
  args: readonly string[],
  init: Omit<ProcessRunInit, 'cwd'> = {},
): Promise<GitResult | 'missing'> {
  return git($, folder, args, { timeoutMs: hookLimit, ...init })
}
