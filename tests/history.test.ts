// Whether a folder has git, by the one function that the order, the dispatch and the look at the folder ask.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { GitResult } from '../mod/io/git.ts'
import { historyOf } from '../mod/io/history.ts'
import { inProject, makeCaller, withGit } from './caller.ts'
import { makeGit } from './git.ts'

/** A folder that the repository around it ignores, with signs that a pattern would read. */
const site = '/shop/out/Für [1]'
const tree = '/shop/.claude/worktrees/till'

/** The project `/shop`, whose repository ignores `out` and the folder of the agents' trees, with one tree there. */
function shop() {
  const project = inProject(
    makeCaller({ files: { '/shop/.gitignore': 'out/\n', [`${site}/index.html`]: '', '/elsewhere/a.txt': '' } }),
  )
  project.files.set('/shop/.git/info/exclude', '.claude/worktrees/\n')
  project.made.run('/shop', ['worktree', 'add', '-b', 'till', tree])
  return project
}

/** A folder where git ends with 128 and says this. */
const refusing = (stderr: string, files = {}): EngineInterface => {
  const answer: GitResult = { exitCode: 128, stdout: '', stderr: `${stderr}\n` }
  return { ...makeCaller({ files }).$, process: { run: () => Promise.resolve(answer) } } as unknown as EngineInterface
}

test('a folder has git where its repository has a commit and does not ignore it', async () => {
  const { $, made } = shop()
  const commit = made.commitOf('main')
  const checkout = { git: 'yes', mainCheckout: null, branch: 'main', commit }
  const none = { git: 'no', outer: null, hasRepository: false }
  expect(await historyOf($, '/shop')).toEqual(checkout)
  expect(await historyOf($, '/elsewhere')).toEqual(none)
  expect(await historyOf($, site)).toEqual({ ...none, outer: '/shop' })
  // The main checkout ignores the tree, and the tree's own checkout is the one that counts.
  expect(await historyOf($, tree)).toEqual({ ...checkout, mainCheckout: '/shop', branch: 'till' })
  made.run(tree, ['switch', '--detach', 'till'])
  expect(await historyOf($, tree)).toEqual({ ...checkout, mainCheckout: '/shop', branch: null })

  const begun = makeCaller()
  const git = makeGit(begun.files)
  git.run('/shop', ['init', '-b', 'main'])
  expect(await historyOf(withGit(begun, git).$, '/shop')).toEqual({ ...none, hasRepository: true })
})

test('where git is missing, or cannot read what stands there, the folder does not count as one without git', async () => {
  expect(await historyOf(makeCaller().$, '/shop')).toEqual({ git: 'missing' })
  const outside = 'fatal: not a git repository (or any of the parent directories): .git'
  for (const [refusal, files] of [
    // In a repository without a checkout.
    ['fatal: this operation must be run in a work tree', {}],
    ['fatal: not a git repository: /gone/.git/worktrees/x', {}],
    // Git says the same over a `.git` that is half made as where there is none.
    [outside, { '/shop/.git/HEAD': '' }],
  ] as const) {
    expect(await historyOf(refusing(refusal, files), '/shop/site')).toEqual({ git: 'unreadable', refusal })
  }

  // Over a damaged file of the branch git finds no commit, as where there is none yet, and over a damaged index it cannot
  // say what the repository ignores.
  const { $ } = shop()
  const failing = (question: string, stderr: string): EngineInterface => {
    const run = (argv: readonly string[], init: object) =>
      argv.includes(question) ? Promise.resolve({ exitCode: 128, stdout: '', stderr }) : $.process.run(argv, init)
    return { ...$, process: { run } } as unknown as EngineInterface
  }
  const broken = 'fatal: failed to resolve HEAD as a valid ref'
  expect(await historyOf(failing('branch', broken), '/shop')).toEqual({ git: 'unreadable', refusal: broken })
  await expect(historyOf(failing('check-ignore', 'fatal: index file corrupt'), site)).rejects.toThrow('corrupt')
})
