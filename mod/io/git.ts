// Runs git. Every call of the program's goes through here, or through `gitWithHooks` where a commit hook has to run, or
// through `hitsInPush` in mod/io/push-check.ts, which reads more than one call gives back.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { gitTexts } from '../text/git.ts'
import { workTexts } from '../text/work.ts'

/** What came of a call of git's. Whoever wants no more than why it did not do what it was asked takes `words`. */
export type GitAnswer =
  /** `warned` is what it said beside what it printed. */
  | { readonly kind: 'done'; readonly printed: string; readonly warned: string }
  /** It printed more than the 4 MiB a call gives back. It did what it was told, and no question has its whole answer. */
  | { readonly kind: 'cut'; readonly words: string }
  /** By an exit code of 1 git says "no" or "none" to some questions. `words` are its own, those of a hook among them. */
  | { readonly kind: 'refused'; readonly code: number; readonly printed: string; readonly words: string }
  /**
   * It could not be started: the computer has none, a Mac has only Apple's stand-in for it, or the folder is not there,
   * which a caller that may have lost it looks at first.
   */
  | { readonly kind: 'missing'; readonly words: string }

type Init = Omit<ProcessRunInit, 'cwd'>

/**
 * What `/usr/bin/git` of a Mac says in place of a git, where Apple's developer tools were never installed or went with an
 * update. A commit hook may speak of `xcrun` in other words.
 */
const isStandIn = /^(?:xcode-select: |xcrun: error: invalid active developer path)/m

/**
 * Runs git. A call that ran out of its time rejects, which `isLate` tells. Git speaks in its own words, since callers read
 * them, and runs with the repository's hooks switched off, as Claude Code starts every git of a mod's. A look, such as
 * `status`, takes no lock, so that no `git add` of the person's or of an agent's fails beside it.
 */
export async function git($: EngineInterface, folder: string, args: readonly string[], init: Init = {}): Promise<GitAnswer> {
  const missing = { kind: 'missing', words: gitTexts.missing } as const
  try {
    const env = { LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0', ...init.env }
    const { exitCode, stdout, stderr, isStdoutTruncated } = await $.process.run(['git', ...args], { ...init, cwd: folder, env })
    if (exitCode !== 0) {
      if (isStandIn.test(stderr)) return missing
      return { kind: 'refused', code: exitCode, printed: stdout, words: `${stdout}\n${stderr}`.trim() }
    }
    return isStdoutTruncated ? { kind: 'cut', words: gitTexts.cut } : { kind: 'done', printed: stdout, warned: stderr }
  } catch (error) {
    if (!String(error).includes('failed to start')) throw error
    return missing
  }
}

/** Whether Claude Code ended the call since its time was over, by the words `$.process.run` rejects with then. */
export const isLate = (fault: unknown): boolean => /\baborted: still running after \d+/.test(String(fault))

/** Why git did not do what it was told, or `null` where it did, also where it said too much of it. */
export const refusalIn = (answer: GitAnswer): string | null =>
  answer.kind === 'done' || answer.kind === 'cut' ? null : answer.words

/** Has git do something, and gives why it did not, or `null`. */
export async function tell($: EngineInterface, folder: string, args: readonly string[], init: Init = {}): Promise<string | null> {
  return refusalIn(await git($, folder, args, init))
}

/** What git prints. That it fails, or gives no whole answer, is a fault here, for a question that has an answer. */
export async function ask($: EngineInterface, folder: string, args: readonly string[], init: Init = {}): Promise<string> {
  const answer = await git($, folder, args, init)
  if (answer.kind !== 'done') throw faultOf(args, answer.words)
  return answer.printed
}

const faultOf = (args: readonly string[], words: string): Error => new Error(`git ${args.join(' ')}: ${words}`)

/** The lines git prints, as `ask` gives the whole. */
export async function askLines($: EngineInterface, folder: string, args: readonly string[]): Promise<readonly string[]> {
  return (await ask($, folder, args)).split('\n').filter((line) => line !== '')
}

/** Why nothing may begin in this checkout while git's own lock stands there, or `null`, also where git does not answer. */
export async function whatHolds($: EngineInterface, folder: string): Promise<string | null> {
  const answer = await git($, folder, ['rev-parse', '--git-path', 'index.lock'])
  if (answer.kind !== 'done') return null
  const named = answer.printed.trim()
  // A linked worktree has its lock in the main checkout, and git names that one whole.
  const lock = /^(?:\/|[A-Za-z]:)/.test(named) ? named : `${folder}/${named}`
  if (!(await $.fs.exists(lock))) return null
  // Not whether a commit stands at HEAD: on a new branch without one Git may have been writing another branch's files.
  return (await ask($, folder, ['for-each-ref', '--format=%(refname)'])) === ''
    ? workTexts.firstCutOff(folder, lock)
    : workTexts.gitCutOff(folder, lock)
}

/** The commit a name stands for, or `null` where there is no such name. Any other failure is a fault. */
export async function commitAt($: EngineInterface, folder: string, name: string): Promise<string | null> {
  const args = ['rev-parse', '--verify', '--quiet', name]
  const answer = await git($, folder, args)
  if (answer.kind === 'done') return answer.printed.trim()
  if (answer.kind === 'refused' && answer.code === 1) return null
  throw faultOf(args, answer.words)
}

/**
 * Whether `commit` is `other` or lies before it. Where git cannot say, as of a commit it does not know, that is a fault, and
 * a plain no where the caller asks for it.
 */
export async function isIn(
  $: EngineInterface,
  folder: string,
  commit: string,
  other: string,
  whereUnsure?: 'no',
): Promise<boolean> {
  const args = ['merge-base', '--is-ancestor', commit, other]
  const answer = await git($, folder, args)
  if (answer.kind === 'done') return true
  if (whereUnsure === 'no' || (answer.kind === 'refused' && answer.code === 1)) return false
  throw faultOf(args, answer.words)
}
