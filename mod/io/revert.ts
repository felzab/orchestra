// The commit that takes a landing back, and whether one was taken back.
import type { EngineInterface } from 'claude-code'
import { git } from './git.ts'

/** A commit that takes others back, each by the name its message gives it, which may be a shortened one. */
interface Undo {
  readonly commit: string
  readonly takesBack: readonly string[]
}

/**
 * Each undo behind this commit, on the branch that ends at `upTo`: that of a later commit is among them too. Git alone is
 * asked, since the log and the plan's item can lack an undo that a kill cut short: it writes the line "This reverts commit"
 * into each undo, also into one whose subject reads "Reapply", as an undo of an undo's does
 * (https://git-scm.com/docs/git-revert).
 */
export async function undosBehind(
  $: EngineInterface,
  folder: string,
  commit: string,
  upTo = 'HEAD',
): Promise<readonly Undo[]> {
  // The other messages can be more than a call gives back.
  const only = '--grep=This reverts commit'
  const answer = await git($, folder, ['log', '-z', only, '--format=%H%n%B', `${commit}..${upTo}`])
  if (answer === 'missing') throw new Error('git could not be started')
  if (answer.exitCode !== 0) throw new Error(`git log ended with ${String(answer.exitCode)}: ${answer.stderr.trim()}`)
  return answer.stdout.split('\0').map((text) => ({
    commit: text.slice(0, text.indexOf('\n')),
    // `revert.reference` in the person's configuration makes git shorten the name there.
    takesBack: [...text.matchAll(/^This reverts commit ([0-9a-f]{4,64})\b/gm)].map(([, name = '']) => name),
  }))
}

/** Those of these undos, the newest first, that took back one of these commits, or an undo of one. */
export function undosOf(undos: readonly Undo[], commits: readonly string[]): ReadonlySet<string> {
  const found = new Set<string>()
  for (const { commit, takesBack } of undos.toReversed()) {
    const known = [...commits, ...found]
    if (takesBack.some((name) => known.some((one) => isSame(name, one)))) found.add(commit)
  }
  return found
}

/** Whether two names of a commit, of which either may be shortened, are of the same one. */
const isSame = (one: string, other: string): boolean => one.startsWith(other) || other.startsWith(one)
