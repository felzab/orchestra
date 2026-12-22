// Whether a folder has git. Every part of orchestra that asks it asks here, so that the order, the dispatch and the look
// at the folder never answer it differently.
import type { EngineInterface } from 'claude-code'
import type { History } from '../core/folder.ts'
import { git, type GitResult } from './git.ts'
import { reach } from './store.ts'
import { below, isIgnored, saysOutside } from './workspace.ts'

/**
 * As git itself says. Claude Code's own look answers the repository further up also where that one ignores the folder, and
 * then an agent's tree would be a copy of the wrong project. It is asked for the main checkout alone, since it makes the
 * trees there. A `yes` is no promise that it can make one: after git is set up within a session it still refuses
 * (docs/platform.md, "What makes Claude Code see new git").
 */
export async function historyOf($: EngineInterface, folder: string): Promise<History> {
  const top = await git($, folder, ['rev-parse', '--show-toplevel'])
  if (top === 'missing') return { git: 'missing' }
  if (top.exitCode !== 0) {
    // Over a `.git` that is half made git says the same as where there is none.
    const isOutside = saysOutside(top.stderr) && (await findGitAbove($, folder)) === null
    return isOutside
      ? { git: 'no', outer: null, hasRepository: false }
      : { git: 'unreadable', refusal: top.stderr.trim() }
  }
  if (await isIgnored($, folder)) return { git: 'no', outer: lineOf(top), hasRepository: false }
  const [commit, branch, copy] = await Promise.all([
    git($, folder, ['rev-parse', '--verify', '--quiet', 'HEAD']).then(lineOf),
    git($, folder, ['branch', '--show-current']),
    $.vcs.detect({ path: folder }),
  ])
  // The first question gives nothing over a damaged file of the branch, as where there is no commit yet. This one fails.
  if (branch !== 'missing' && branch.exitCode !== 0) return { git: 'unreadable', refusal: branch.stderr.trim() }
  if (commit === '') return { git: 'no', outer: null, hasRepository: true }
  const mainCheckout = copy === null || copy.mainRoot === copy.root ? null : copy.mainRoot
  return { git: 'yes', mainCheckout, branch: lineOf(branch) || null, commit }
}

const lineOf = (answer: GitResult | 'missing'): string =>
  answer === 'missing' ? '' : answer.stdout.replace(/\r?\n$/, '')

/** The path of the nearest `.git` in the folder or in one above it, or `null` where none stands. */
export async function findGitAbove($: EngineInterface, folder: string): Promise<string | null> {
  const names = folder.split('/')
  const paths = names.map((_, index) => below(names.slice(0, names.length - index).join('/'), '.git'))
  const found = await Promise.all(paths.map((path) => reach($, path, $.fs.exists(path))))
  return paths.find((_, index) => found[index]?.kind === 'found' && found[index].value) ?? null
}
