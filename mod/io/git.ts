// Runs git. Every call of the program's goes through here, or through `gitWithHooks` where a commit hook has to run, or
// through `hitsInPush` in mod/io/push-check.ts, which reads more than one call gives back.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { workTexts } from '../text/work.ts'

export interface GitResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
  /** Set where git printed more than the 4 MiB a call gives back, so that `stdout` is only their beginning. */
  readonly isCut?: true
}

/**
 * What `/usr/bin/git` of a Mac says in place of a git, where Apple's developer tools were never installed or went with an
 * update. A commit hook may speak of `xcrun` in other words.
 */
const isStandIn = /^(?:xcode-select: |xcrun: error: invalid active developer path)/m

/**
 * What git answered, whatever its exit code, or `missing` where it could not be started: the computer has none, a Mac has
 * only Apple's stand-in for it, or `folder` is not there, which a caller that may have lost it looks at first. A call that ran out of its time rejects. Git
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
    if (exitCode !== 0 && isStandIn.test(stderr)) return 'missing'
    return { exitCode, stdout, stderr, ...(answer.isStdoutTruncated ? { isCut: true } : {}) }
  } catch (error) {
    if (!String(error).includes('failed to start')) throw error
    return 'missing'
  }
}

/**
 * What git prints. That it fails is a fault here, for a question that has an answer, and so is an answer longer than a call
 * gives back where the caller asks for that.
 */
export async function ask(
  $: EngineInterface,
  folder: string,
  args: readonly string[],
  { whereCut, ...init }: Omit<ProcessRunInit, 'cwd'> & { readonly whereCut?: 'throws' } = {},
): Promise<string> {
  const answer = await git($, folder, args, init)
  if (answer === 'missing') throw new Error('git could not be started')
  if (answer.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${answer.stderr.trim()}`)
  if (whereCut === 'throws' && answer.isCut) throw new Error('git gave no whole answer')
  return answer.stdout
}

/** The lines git prints, as `ask` gives the whole. */
export async function askLines($: EngineInterface, folder: string, args: readonly string[]): Promise<readonly string[]> {
  return (await ask($, folder, args)).split('\n').filter((line) => line !== '')
}

/** Why nothing may begin in this checkout while git's own lock stands there, or `null`, also where git does not answer. */
export async function whatHolds($: EngineInterface, folder: string): Promise<string | null> {
  const answer = await git($, folder, ['rev-parse', '--git-path', 'index.lock'])
  if (answer === 'missing' || answer.exitCode !== 0) return null
  const named = answer.stdout.trim()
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
  const answer = await git($, folder, ['rev-parse', '--verify', '--quiet', name])
  if (answer === 'missing') throw new Error('git could not be started')
  if (answer.exitCode > 1) throw new Error(`git rev-parse ${name}: ${answer.stderr.trim()}`)
  return answer.exitCode === 0 ? answer.stdout.trim() : null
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
  const answer = await git($, folder, ['merge-base', '--is-ancestor', commit, other])
  if (whereUnsure === undefined) {
    if (answer === 'missing') throw new Error('git could not be started')
    if (answer.exitCode > 1) throw new Error(`git merge-base: ${answer.stderr.trim()}`)
  }
  return answer !== 'missing' && answer.exitCode === 0
}
