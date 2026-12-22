// The commit that takes a landing back, and whether one was taken back.
import type { EngineInterface } from 'claude-code'
import type { Phase, Scope } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'
import { git } from './git.ts'

/** Reverts the landing of this commit, or leaves every file as it was and says what stood in the way. */
export function revert($: EngineInterface, scope: Scope, landing: string): Promise<Phase<{ readonly commit: string }>>
export function revert(): Promise<Phase<{ readonly commit: string }>> {
  return Promise.resolve({ kind: 'stops', text: notYetTexts.step })
}

/**
 * The commit that took this one back, a landing or the undo of one, on the branch that ends at `upTo`, or `null`
 * where none did. Git alone is asked, since the log and the plan's item can lack an undo that a kill cut short: it writes
 * the line "This reverts commit" into each undo, also into one whose subject reads "Reapply", as an undo of an undo's does
 * (https://git-scm.com/docs/git-revert). An undo that was itself taken back counts no more, however often that goes on.
 */
export async function undoOf(
  $: EngineInterface,
  folder: string,
  commit: string,
  upTo = 'HEAD',
): Promise<string | null> {
  const answer = await git($, folder, ['log', '--no-show-signature', '-z', '--format=%H%n%B', `${commit}..${upTo}`])
  if (answer === 'missing') throw new Error('git could not be started')
  if (answer.exitCode !== 0) throw new Error(`git log ended with ${String(answer.exitCode)}: ${answer.stderr.trim()}`)
  const undos = answer.stdout.split('\0').map((text) => ({
    commit: text.slice(0, text.indexOf('\n')),
    // `revert.reference` in the person's configuration makes git shorten the name there.
    takesBack: [...text.matchAll(/^This reverts commit ([0-9a-f]{4,64})\b/gm)].map(([, name = '']) => name),
  }))
  const standing = (one: string): string | null =>
    undos.find((undo) => undo.takesBack.some((name) => isSame(name, one)) && standing(undo.commit) === null)?.commit ??
    null
  return standing(commit)
}

/** Whether this commit has been taken back and still is, as `undoOf` finds it. */
export async function isUndone($: EngineInterface, folder: string, commit: string): Promise<boolean> {
  return (await undoOf($, folder, commit)) !== null
}

/** Whether two names of a commit, of which either may be shortened, are of the same one. */
const isSame = (one: string, other: string): boolean => one.startsWith(other) || other.startsWith(one)
