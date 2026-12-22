// Runs git. Every call of the program's goes through here, or through `gitWithHooks` where a commit hook has to run.
import type { EngineInterface, ProcessRunInit } from 'claude-code'

export interface GitResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
  /** Set where git printed more than the 4 MiB a call gives back, so that `stdout` is only their beginning. */
  readonly isCut?: true
}

/**
 * What git answered, whatever its exit code, or `missing` where it could not be started: the computer has none, or
 * `folder` is not there, which a caller that may have lost it looks at first. A call that ran out of its time rejects. Git
 * speaks in its own words, since callers read them, and runs with the repository's hooks switched off, as Claude Code
 * starts every git of a mod's. A look, such as `status`, takes no lock, so that no `git add` of the person's or of an
 * agent's fails beside it.
 */
export async function git(
  $: EngineInterface,
  folder: string,
  args: readonly string[],
  init: Omit<ProcessRunInit, 'cwd'> = {},
): Promise<GitResult | 'missing'> {
  try {
    const env = { LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0', ...init.env }
    const answer = await $.process.run(['git', ...args], { ...init, cwd: folder, env })
    const { exitCode, stdout, stderr } = answer
    return { exitCode, stdout, stderr, ...(answer.isStdoutTruncated ? { isCut: true } : {}) }
  } catch (error) {
    if (!String(error).includes('failed to start')) throw error
    return 'missing'
  }
}
