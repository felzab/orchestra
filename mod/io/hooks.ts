// The project's own commit hooks, which Claude Code switches off for a git that a mod starts.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { git, type GitResult } from './git.ts'

/** The most `$.process.run` takes, in milliseconds. Its own default of 30 seconds would end a hook that runs the tests. */
const hookLimit = 600_000

/**
 * `git` for each commit and merge but the first commit of a set-up, with the project's hooks in force. It has ten
 * minutes. Where git cannot say which folder holds the hooks, its answer to that is given back and nothing is committed,
 * since the commit would go through unchecked.
 */
export async function gitWithHooks(
  $: EngineInterface,
  folder: string,
  args: readonly string[],
  init: Omit<ProcessRunInit, 'cwd'> = {},
): Promise<GitResult | 'missing'> {
  const named = await git($, folder, ['config', '--show-scope', '--get-all', 'core.hooksPath'])
  // It ends with 1 where there is no value.
  if (named === 'missing' || named.exitCode > 1) return named
  // Claude Code's own values, which switch the hooks off, have the scope `command`.
  const own = named.stdout.split('\n').filter((line) => line !== '' && !line.startsWith('command\t'))
  let hooks = own.at(-1)?.replace(/^[^\t]*\t/, '')
  if (hooks === undefined) {
    // Below the top git prints `../.git`, but reads a relative folder of hooks from the top.
    const common = await git($, folder, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
    if (common === 'missing' || common.exitCode !== 0) return common
    hooks = `${common.stdout.replace(/\n$/, '')}/hooks`
  }
  return git($, folder, ['-c', `core.hooksPath=${hooks}`, ...args], { timeoutMs: hookLimit, ...init })
}
