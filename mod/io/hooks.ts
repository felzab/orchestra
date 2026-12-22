// The project's own commit hooks, which Claude Code switches off for a git that a mod starts.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { git, type GitResult } from './git.ts'
import { findWorkspace } from './workspace.ts'

/** The most `$.process.run` takes, in milliseconds. Its own default of 30 seconds would end a hook that runs the tests. */
const hookLimit = 600_000

/**
 * `git` for each commit and merge but the first commit of a set-up, with the project's hooks in force. It has ten
 * minutes. Where git cannot say which folder holds the hooks, its answer to that is given back and nothing is committed,
 * since the commit would go through unchecked. A hook gets the person's own locale, by which some programs read text.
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
  } else hooks = await findHooks($, folder, hooks)
  // Without the `LC_ALL=C` of `git` its words stay English by this one, which goes before the locale for messages alone
  // (https://www.gnu.org/software/gettext/manual/html_node/The-LANGUAGE-variable.html).
  const env = { LC_ALL: (await $.env.get('LC_ALL')) ?? '', LANGUAGE: 'en' }
  return git($, folder, ['-c', `core.hooksPath=${hooks}`, ...args], { timeoutMs: hookLimit, env, ...init })
}

/** Whether Claude Code ended the call since its time was over, by the words `$.process.run` rejects with then. */
export const isLate = (fault: unknown): boolean => /\baborted: still running after \d+/.test(String(fault))

/**
 * Where the hooks of a commit in `folder` stand, a checkout's top. Git reads a relative `core.hooksPath` from the checkout
 * it runs in (git-config) and passes over a hook that is not there. husky has git ignore its folder, `.husky/_`, so an
 * agent's copy lacks it, and a commit there would go through unchecked: then the one in the session's checkout counts.
 */
async function findHooks($: EngineInterface, folder: string, named: string): Promise<string> {
  // Whole paths, `~/` and `%(prefix)/`.
  if (/^(?:[/\\~]|[A-Za-z]:|%\()/.test(named) || (await $.fs.exists(`${folder}/${named}`))) return named
  const { path } = await findWorkspace($, await $.session.root())
  const there = `${path}/${named}`
  return (await $.fs.exists(there)) ? there : named
}
