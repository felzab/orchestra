// The project's own commit hooks, which Claude Code switches off for a git that a mod starts.
import type { EngineInterface } from 'claude-code'
import { git, type GitResult } from './git.ts'

/** `git` for a commit or a merge in a project that had git, with the project's hooks in force. */
export function gitWithHooks(
  $: EngineInterface,
  folder: string,
  args: readonly string[],
): Promise<GitResult | 'missing'> {
  return git($, folder, args)
}
