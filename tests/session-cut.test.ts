// The branch of a session.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Session, Work } from '../mod/core/records.ts'
import type { Phase } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { cutBranch } from '../mod/io/session-cut.ts'
import { sessionCutTexts } from '../mod/text/session-cut.ts'
import { data, makeCaller, me, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const goes: Phase = { kind: 'goes', said: [] }
/** One more commit on the branch that is checked out. */
const more = 'commit --allow-empty -m more'
const record = `${data}/shop/work.json`
/** Calls of git in `/shop`, each by its words. A name alone makes that branch and one commit on it. */
type Steps = readonly string[]

/** The project `/shop` with one commit on `first`, and its session `shop-1`, whose record holds `change` besides. */
function shopOn(first: string, steps: Steps = [], change: Partial<Session> = {}) {
  const engine = makeCaller(worked(me, change))
  const git = makeGit(engine.files)
  const call = (words: string, folder = '/shop'): string => {
    const { exitCode, stdout, stderr } = git.run(folder, words.split(' '))
    if (exitCode !== 0) throw new Error(`git ${words}: ${stderr}`)
    return stdout.trim()
  }
  call(`init -b ${first}`)
  call('add -A')
  call('commit -m first')
  for (const step of steps) {
    if (step.includes(' ')) call(step)
    else for (const words of [`switch -c ${step}`, more]) call(words)
  }
  const session = (): Partial<Session> => {
    const { branch, base, isBranchOurs } =
      (JSON.parse(engine.files.get(record) ?? '') as Work).sessions.find(({ name }) => name === 'shop-1') ?? {}
    return { branch, base, isBranchOurs }
  }
  /** Each call of git the program made: its words, its folder, its time, and what the record held then. */
  const calls: { words: string; cwd?: string; timeoutMs?: number; held: Partial<Session> }[] = []
  const made = withGit(engine, git)
  const process = {
    run: (argv: readonly string[], init: ProcessRunInit) => {
      const { cwd, timeoutMs } = init
      calls.push({ words: argv.slice(1).join(' '), cwd, timeoutMs, held: session() })
      return made.$.process.run([...argv], init)
    },
  }
  const cut = async (base: string | null = null, folder = '/shop'): Promise<Phase> => {
    const root = { ...made.$.session, root: () => Promise.resolve(folder) }
    // Claude Code's own guess at the default branch, by which no session is cut.
    const detect = async (at: { path: string }) => ({ ...(await made.$.vcs.detect(at)), defaultBranch: 'guessed' })
    const $ = { ...made.$, process, session: root, vcs: { detect } } as unknown as EngineInterface
    return cutBranch($, await makeScope($, run), 'shop-1', base)
  }
  const switches = (): readonly string[] =>
    calls.map(({ words }) => words).filter((words) => words.startsWith('switch'))
  return { files: engine.files, git, call, calls, cut, session, switches }
}

const ours = (branch: string, base: string | null): Partial<Session> => ({ branch, base, isBranchOurs: true })
const emptied: Partial<Session> = { branch: null, base: null, isBranchOurs: undefined }

const remote = 'remote add origin https://example.com/shop.git'
/** The remote's default branch is `trunk`, which holds a commit more there than here. */
const behind = [remote, more, 'push origin trunk', 'remote set-head origin trunk', 'switch --detach HEAD~1']
const back = ['branch -D trunk', 'switch -c trunk']

test('a session begins at the branch that was given, else at the one that is set, else at the default one', async () => {
  const cases: readonly {
    readonly first: string
    readonly steps?: Steps
    readonly given?: string
    readonly set?: string
    readonly base: string
    /** The commit it begins at, where that is not the tip of the local branch. */
    readonly at?: string
  }[] = [
    { first: 'main', steps: ['given', 'set'], given: 'given', set: 'set', base: 'given' },
    { first: 'main', steps: ['set'], set: 'origin/set', base: 'set' },
    { first: 'trunk', steps: [remote, 'push origin trunk', 'remote set-head origin trunk', 'main'], base: 'trunk' },
    { first: 'master', steps: ['main'], base: 'main' },
    { first: 'master', steps: ['side'], base: 'master' },
    { first: 'work', base: 'work' },
    // The remote has renamed `old`, and its `HEAD` goes on naming it.
    {
      first: 'old',
      steps: [
        remote,
        'push origin old',
        'remote set-head origin old',
        'main',
        'push origin --delete old',
        'branch -D old',
      ],
      base: 'main',
    },
    // Commits nobody pushed.
    { first: 'trunk', steps: [remote, 'push origin trunk', 'remote set-head origin trunk', more], base: 'trunk' },
    { first: 'trunk', steps: [...behind, ...back], base: 'trunk', at: 'origin/trunk' },
    { first: 'trunk', steps: [...behind, ...back, more], base: 'trunk' },
    // The branch stands on the remote alone.
    { first: 'trunk', steps: [...behind, 'branch -D trunk'], base: 'trunk', at: 'origin/trunk' },
  ]
  for (const { first, steps = [], given, set, base, at = base } of cases) {
    const shop = shopOn(first, steps)
    if (set !== undefined) shop.files.set('/shop/.claude/orchestra/config.json', JSON.stringify({ base: set }))
    const tip = shop.git.commitOf(at)
    expect(await shop.cut(given)).toEqual(goes)
    expect([shop.session(), shop.call('branch --show-current')]).toEqual([ours('shop-1', base), 'shop-1'])
    expect(shop.git.commitOf('shop-1')).toBe(tip)
    // A plain `git push` of the person's would aim at the base.
    expect(shop.git.run('/shop', ['config', 'branch.shop-1.merge']).exitCode).toBe(1)
  }
})

test('the record names the branch before git makes it, and git has ten minutes and spares ignored files', async () => {
  const shop = shopOn('main')
  expect(await shop.cut()).toEqual(goes)
  expect(shop.calls.at(-1)).toEqual({
    words: 'switch --no-overwrite-ignore --no-track -c shop-1 refs/heads/main',
    cwd: '/shop',
    timeoutMs: 600_000,
    held: ours('shop-1', 'main'),
  })
})

test('where git makes no branch the call stops with its words, and neither checkout nor record name one', async () => {
  const shop = shopOn('main', ['switch -c side'])
  shop.files.set('/shop/a.txt', 'side')
  shop.call('commit -am side')
  shop.files.set('/shop/a.txt', 'mine')
  // The second can stand in a project's file. Taken for an option, it would throw the person's changes away.
  for (const [base, ref] of [
    ['main', 'refs/heads/main'],
    ['--discard-changes', 'refs/heads/--discard-changes'],
  ] as const) {
    const { stderr } = shop.git.run('/shop', ['switch', '-c', 'shop-1', ref])
    const text = sessionCutTexts.notCut('shop-1', stderr.trim())
    expect(await shop.cut(base)).toEqual({ kind: 'stops', text })
    expect(shop.session()).toEqual(emptied)
    expect([shop.call('branch --show-current'), shop.files.get('/shop/a.txt')]).toEqual(['side', 'mine'])
  }
})

test('a second call makes the branch that is missing, checks out the one that stands, and else does nothing', async () => {
  const cut = '--no-track -c shop-1'
  const cases: readonly (readonly [string, Steps, Partial<Session>, readonly string[]])[] = [
    ['it is checked out', ['switch -c shop-1'], ours('shop-1', 'main'), []],
    ['another one is', ['switch -c shop-1', 'switch main'], ours('shop-1', 'main'), ['shop-1']],
    ['a kill came before git made it', ['switch -c dev'], ours('shop-1', 'dev'), [`${cut} refs/heads/dev`]],
  ]
  for (const [, steps, before, expected] of cases) {
    const shop = shopOn('main', steps, before)
    expect(await shop.cut()).toEqual(goes)
    expect(shop.switches()).toEqual(expected.map((words) => `switch --no-overwrite-ignore ${words}`))
    expect([shop.call('branch --show-current'), shop.session()]).toEqual(['shop-1', before])
  }
})

test('a branch that stands and that git does not check out stays in the record', async () => {
  const shop = shopOn('main', ['switch -c shop-1'], ours('shop-1', 'main'))
  shop.files.set('/shop/a.txt', 'session')
  shop.call('commit -am session')
  shop.call('switch main')
  shop.files.set('/shop/a.txt', 'mine')
  expect(await shop.cut()).toMatchObject({ kind: 'stops' })
  expect(shop.session()).toEqual(ours('shop-1', 'main'))
})

test('a linked worktree keeps its branch, one without a branch gets one, and the main checkout is left alone', async () => {
  for (const [words, branch, isOurs] of [
    ['worktree add -b mine /tree', 'mine', false],
    ['worktree add --detach /tree', 'shop-1', true],
  ] as const) {
    const shop = shopOn('main', [words])
    const status = shop.call('status --porcelain')
    expect(await shop.cut(null, '/tree')).toEqual(goes)
    expect(shop.git.checkouts()).toEqual([
      { path: '/shop', branch: 'main' },
      { path: '/tree', branch },
    ])
    expect(shop.session()).toEqual(isOurs ? ours('shop-1', 'main') : { branch, base: null, isBranchOurs: false })
    expect(shop.call('status --porcelain')).toBe(status)
    expect(shop.calls.filter(({ cwd }) => cwd !== '/tree')).toEqual([])
    expect(shop.switches()).toHaveLength(isOurs ? 1 : 0)
  }
})
