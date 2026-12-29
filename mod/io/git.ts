// Runs git, in its own words, since callers read them, and in a look without a lock, so that no `git add` beside it fails.
// Claude Code switches the repository's hooks off in each git a mod starts (docs/platform.md, "Git as a mod starts it").
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { gitTexts } from '../text/store.ts'

export type GitAnswer =
  | { readonly kind: 'done'; readonly printed: string }
  /** By an exit code of 1 git says "no" or "none" to some questions. */
  | { readonly kind: 'refused'; readonly code: number; readonly words: string }
  /** The computer has none, a Mac has only Apple's stand-in for it, or the folder is not there. */
  | { readonly kind: 'missing'; readonly words: string }

/** What `/usr/bin/git` of a Mac says in place of a git where Apple's developer tools were never installed. */
const isStandIn = /^(?:xcode-select: |xcrun: error: invalid active developer path)/m

const missing = { kind: 'missing', words: gitTexts.missing } as const

/** A call that ran out of its time, 30 seconds unless `init` says otherwise, rejects. So does one that printed more than 4 MiB. */
export async function git(
  $: EngineInterface,
  folder: string,
  args: readonly string[],
  init: Omit<ProcessRunInit, 'cwd'> = {},
): Promise<GitAnswer> {
  try {
    const env = { LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0', ...init.env }
    const { exitCode, stdout, stderr, isStdoutTruncated } = await $.process.run(['git', ...args], { ...init, cwd: folder, env })
    if (exitCode !== 0)
      return isStandIn.test(stderr) ? missing : { kind: 'refused', code: exitCode, words: `${stdout}\n${stderr}`.trim() }
    if (isStdoutTruncated) throw new Error('git printed more than 4 MiB')
    return { kind: 'done', printed: stdout }
  } catch (error) {
    if (!String(error).includes('failed to start')) throw error
    return missing
  }
}

/**
 * What keeps a git that asks a server from asking anybody to sign in: in a terminal and by a window of its own
 * (https://git-scm.com/docs/gitcredentials, "Requesting credentials"), by its credential manager, and by ssh.
 */
export const unasked = { GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', GCM_INTERACTIVE: 'never', SSH_ASKPASS_REQUIRE: 'never' }

/** What git prints, or `null` where it refuses or is missing. */
export async function ask($: EngineInterface, folder: string, args: readonly string[]): Promise<string | null> {
  const answer = await git($, folder, args)
  return answer.kind === 'done' ? answer.printed : null
}

/** The commit a name stands for, or `null` where there is none and without Git. */
export async function commitAt($: EngineInterface, folder: string, name: string): Promise<string | null> {
  return (await ask($, folder, ['rev-parse', '--verify', '--quiet', `${name}^{commit}`]))?.trim() ?? null
}

/** The files that differ from the last commit, new ones among them, by their paths from the top of the checkout. */
export async function looseFiles($: EngineInterface, folder: string): Promise<readonly string[]> {
  const printed = await ask($, folder, ['status', '--porcelain', '-z', '--no-renames'])
  return (printed ?? '').split('\0').flatMap((row) => (row === '' ? [] : [row.slice(3)]))
}
