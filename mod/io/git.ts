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

/** Ten minutes, the most Claude Code gives a call: a large project takes minutes. */
export const longest = { timeoutMs: 10 * 60 * 1000 }

/** On Windows git takes no path of more than 260 signs unless it is set so, and an agent's copy lies deeper than the project. */
export const longPaths = ['-c', 'core.longpaths=true']

/** The variables of each git: its words in English, and no lock in a look. */
export const gitEnv = { LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0' }

/** A call that ran out of its time, 30 seconds unless `init` says otherwise, rejects. So does one that printed more than 4 MiB. */
export async function git(
  $: EngineInterface,
  folder: string,
  args: readonly string[],
  init: Omit<ProcessRunInit, 'cwd'> = {},
): Promise<GitAnswer> {
  try {
    const env = { ...gitEnv, ...init.env }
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

/** Whether `within` holds all that `ref` does. It is `false` where Git knows one of them not. */
export async function isWithin($: EngineInterface, folder: string, ref: string, within: string): Promise<boolean> {
  return (await git($, folder, ['merge-base', '--is-ancestor', ref, within])).kind === 'done'
}

/** Of the remotes that `git remote` prints, `origin` or the only other one, or `null`. */
export function usualRemote(printed: string | null): string | null {
  const remotes = (printed ?? '').split('\n').filter((name) => name !== '')
  return remotes.includes('origin') ? 'origin' : remotes.length === 1 ? (remotes[0] ?? null) : null
}

/** A checkout of the repository, the main one or a linked worktree. */
interface Checkout {
  readonly path: string
  /** The branch checked out there, or `null` where none is. */
  readonly branch: string | null
  readonly isLocked: boolean
}

export async function listCheckouts($: EngineInterface, folder: string): Promise<readonly Checkout[]> {
  const printed = (await ask($, folder, ['worktree', 'list', '--porcelain'])) ?? ''
  return printed.split('\n\n').flatMap((entry) => {
    const path = /^worktree (.+)$/m.exec(entry)?.[1]
    if (path === undefined) return []
    return [{ path, branch: /^branch refs\/heads\/(.+)$/m.exec(entry)?.[1] ?? null, isLocked: /^locked/m.test(entry) }]
  })
}

/** The files that differ from the last commit, new ones among them, by their paths from the top of the checkout. */
export async function looseFiles($: EngineInterface, folder: string): Promise<readonly string[]> {
  const printed = await ask($, folder, ['status', '--porcelain', '-z', '--no-renames'])
  return (printed ?? '').split('\0').flatMap((row) => (row === '' ? [] : [row.slice(3)]))
}
