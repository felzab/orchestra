// The commit that takes a landing back. What stops the checkout from following to it stands in tests/merge.test.ts.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { revert, undoOf } from '../mod/io/revert.ts'
import { inProject, makeCaller, run, withGit } from './caller.ts'
import { makeGit } from './git.ts'

type Files = Readonly<Record<string, string | null>>

/** Where an undo makes its commit. */
const place = '/home/ada/.cache/orchestra/shop/shop-1/undo'
const late = 'orchestra: $.process.run(git) aborted: still running after 600000ms'

/** The folder /shop with git and these files, in which the person has work of each kind that is in no commit. */
async function shop() {
  const start = { '/shop/a.txt': '1\n2\n3\n', '/shop/gone.txt': 'g\n', '/shop/own.txt': 'own\n', '/shop/b.txt': 'b\n' }
  const engine = inProject(makeCaller({ files: start }))
  const { made, files } = engine
  const git = (...args: string[]) => made.run('/shop', args)
  const write = (changes: Files): void => {
    for (const [path, text] of Object.entries(changes)) {
      if (text === null) files.delete(`/shop/${path}`)
      else files.set(`/shop/${path}`, text)
    }
  }
  const commit = (changes: Files): string => {
    write(changes)
    git('add', '-A')
    git('commit', '-m', 'Work')
    return made.commitOf('HEAD') ?? ''
  }
  /** Merges a branch with these changes, and gives the commit. */
  const land = (changes: Files): string => {
    git('switch', '-c', 'till')
    commit(changes)
    git('switch', 'main')
    git('merge', '--no-ff', '--no-edit', 'till')
    git('branch', '-d', 'till')
    return made.commitOf('HEAD') ?? ''
  }
  const dirty = (): void => {
    write({ 'b.txt': 'staged\n', 'own.txt': 'unsaved\n', 'mine.txt': 'untracked\n' })
    git('add', 'b.txt')
  }
  /** Every file of the person's, what git says of each, and whatever an undo left elsewhere. */
  const state = () => ({
    tip: made.commitOf('HEAD'),
    status: git('status', '--porcelain', '-z', '-uall', '--no-renames').stdout,
    files: [...files].filter(([path]) => path.startsWith('/shop/')).sort(),
    checkouts: made.checkouts().length,
    left: [...files.keys()].filter((path) => path.startsWith(place)),
  })
  /**
   * What happens once git has ended a revert, before the program hears of it. What it throws ends the call, and a code it
   * gives stands in for git's.
   */
  const after: { revert: () => number | undefined } = { revert: () => undefined }
  const process = {
    run: async (argv: readonly string[], init: object) => {
      const answer = await engine.$.process.run(argv, init)
      const exitCode = argv.includes('revert') ? after.revert() : undefined
      return exitCode === undefined ? answer : { ...answer, exitCode }
    },
  }
  const $ = { ...engine.$, process } as unknown as EngineInterface
  const scope = await makeScope($, run)
  const undoAll = (landings: readonly [string, ...string[]], branch = 'main') =>
    revert($, scope, { work: 'shop', session: 'shop-1', branch }, landings)
  const undo = (landing: string, branch?: string) => undoAll([landing], branch)
  return { ...engine, git, write, commit, land, dirty, state, after, undo, undoAll }
}

test('an undo touches the files of its landing alone, and one of an undo brings them back', async () => {
  const { land, undo, dirty, files, made, git } = await shop()
  const landing = land({ 'a.txt': 'till\n', 'new.txt': 'new\n', 'held.txt': 'held\n', 'gone.txt': null })
  dirty()
  made.held.add('/shop/held.txt')
  const texts = () => ['a', 'new', 'gone', 'own', 'b', 'mine'].map((name) => files.get(`/shop/${name}.txt`))

  const undone = await undo(landing)
  // Git ends with 0 where a file that is to go stays, since another program holds it.
  expect(undone).toEqual({ kind: 'goes', commit: made.commitOf('main'), said: [expect.stringContaining('- held.txt')] })
  expect(texts()).toEqual(['1\n2\n3\n', undefined, 'g\n', 'unsaved\n', 'staged\n', 'untracked\n'])
  expect(git('status', '--porcelain', '-z', '-uall', '--no-renames').stdout).toContain('M  b.txt\0')

  made.held.clear()
  files.delete('/shop/held.txt')
  expect(await undo(made.commitOf('main') ?? '')).toEqual({ kind: 'goes', commit: made.commitOf('main'), said: [] })
  expect(texts()).toEqual(['till\n', 'new\n', undefined, 'unsaved\n', 'staged\n', 'untracked\n'])
})

test('whatever stops an undo, the person finds every file as it was, and the answer says why', async () => {
  type Shop = Awaited<ReturnType<typeof shop>>
  const refuse = ({ made }: Shop): void => {
    made.hooks.set('prepare-commit-msg', 'no ticket\n')
  }
  const cases: readonly { says: readonly string[]; begin: (shop: Shop) => void; landing?: string; branch?: string }[] =
    [
      {
        says: ['> error: Your local changes', 'a.txt', 'in no Git commit yet'],
        begin: ({ write }) => {
          write({ 'a.txt': 'mine\n' })
        },
      },
      { says: ['> fatal: bad revision'], begin: () => undefined, landing: '0123456789012345678901234567890123456789' },
      {
        says: ['does not hold what this landing changed'],
        begin: ({ git }) => git('switch', '-c', 'other', 'HEAD~1'),
        branch: 'other',
      },
      { says: ['> no ticket', 'as it was before'], begin: refuse },
      {
        // As git 2.56 ends there, which is its code for an undo with nothing to take back as well.
        says: ['> no ticket', 'as it was before'],
        begin: (made) => {
          refuse(made)
          made.after.revert = () => 1
        },
      },
      {
        says: ['> error: gpg failed', 'as it was before'],
        begin: ({ git }) => git('config', 'commit.gpgsign', 'true'),
      },
      {
        says: ['longer than ten minutes', 'as it was before'],
        begin: (made) => {
          refuse(made)
          made.after.revert = () => {
            throw new Error(late)
          }
        },
      },
    ]
  for (const { says, begin, landing, branch } of cases) {
    const made = await shop()
    const landed = made.land({ 'a.txt': 'till\n', 'gone.txt': null })
    begin(made)
    made.dirty()
    const before = made.state()
    const { kind, text = '' } = { text: undefined, ...(await made.undo(landing ?? landed, branch)) }
    expect([kind, ...says.map((words) => text.includes(words) || text)]).toEqual(['stops', ...says.map(() => true)])
    expect(made.state()).toEqual(before)
  }
})

test('what the person stages while the undo is made stays, at a hook that refuses and at a conflict', async () => {
  for (const isConflict of [false, true]) {
    const { land, commit, undo, dirty, write, git, state, after, made } = await shop()
    const landing = land({ 'a.txt': '1\ntill\n3\n' })
    if (isConflict) commit({ 'a.txt': '1\ntill\nmine\n' })
    else made.hooks.set('prepare-commit-msg', 'no ticket\n')
    dirty()
    const seen: unknown[] = []
    after.revert = () => {
      write({ 'own.txt': 'later\n', 'a.txt': 'later\n' })
      git('add', 'own.txt', 'a.txt')
      seen.push(state().files, state().status)
    }
    const stopped = await undo(landing)
    if (isConflict) expect(stopped).toEqual({ kind: 'conflict', paths: ['a.txt'] })
    else expect(stopped.kind).toBe('stops')
    const now = state()
    expect([now.files, now.status]).toEqual(seen)
    expect([now.checkouts, now.left]).toEqual([1, []])
  }
})

test('several commits go in one that asks the hooks a revert asks, and at a conflict or a refusal none goes', async () => {
  type Shop = Awaited<ReturnType<typeof shop>>
  const cases: readonly (readonly [string, (made: Shop) => void, string])[] = [
    [
      'hooks a revert does not ask',
      ({ made }) => {
        for (const hook of ['pre-commit', 'commit-msg']) made.hooks.set(hook, 'no ticket\n')
      },
      'goes',
    ],
    ['one it asks', ({ made }) => made.hooks.set('prepare-commit-msg', 'no ticket\n'), 'stops'],
    ['a later change on the older one', ({ commit }) => commit({ 'a.txt': 'mine\n2\nthree\n' }), 'conflict'],
  ]
  for (const [name, begin, kind] of cases) {
    const made = await shop()
    const older = made.commit({ 'a.txt': 'one\n2\n3\n' })
    const newer = made.commit({ 'a.txt': 'one\n2\nthree\n', 'new.txt': 'new\n' })
    begin(made)
    made.dirty()
    const before = made.state()
    const undone = await made.undoAll([newer, older])
    expect([name, undone.kind]).toEqual([name, kind])
    if (kind === 'goes') expect(made.files.get('/shop/a.txt')).toBe('1\n2\n3\n')
    else expect(made.state()).toEqual(before)
  }
})

test('an undo whose hook did not end after the commit counts as made', async () => {
  const { land, undo, after, made } = await shop()
  const landing = land({ 'a.txt': 'till\n' })
  after.revert = () => {
    throw new Error(late)
  }
  expect(await undo(landing)).toEqual({ kind: 'goes', commit: made.commitOf('main'), said: [] })
})

test('what a kill left of an undo goes before the next one, and a fault leaves nothing', async () => {
  type Shop = Awaited<ReturnType<typeof shop>>
  const cases: readonly ((made: Shop, tree: string) => void)[] = [
    ({ git }, tree) => {
      git('worktree', 'add', '--detach', tree, 'HEAD')
      git('worktree', 'lock', '--reason', 'initializing', tree)
    },
    ({ files }, tree) => files.set(`${tree}/a.txt`, 'half\n'),
    ({ git, files }, tree) => {
      git('worktree', 'add', '--detach', tree, 'HEAD')
      for (const path of files.keys()) if (path.startsWith(tree)) files.delete(path)
    },
  ]
  for (const leave of cases) {
    const made = await shop()
    const landing = made.land({ 'a.txt': 'till\n' })
    leave(made, `${place}/${landing.slice(0, 12)}`)
    expect((await made.undo(landing)).kind).toBe('goes')
    expect(made.state()).toMatchObject({ checkouts: 1, left: [] })
  }
  const { land, undo, after, state } = await shop()
  const landing = land({ 'a.txt': 'till\n' })
  const before = state()
  after.revert = () => {
    throw new Error('the call was given up')
  }
  await expect(undo(landing)).rejects.toThrow('given up')
  expect(state()).toEqual(before)
})

test('of two undos at the same moment each takes back its own landing or says that it did not', async () => {
  const { land, undo, git, state } = await shop()
  const landings = [land({ 'a.txt': 'till\n' }), land({ 'new.txt': 'new\n' })]
  const undone = await Promise.all(landings.map((landing) => undo(landing)))
  const made = undone.flatMap((one, at) => (one.kind === 'goes' ? [[landings[at], one.commit]] : []))
  expect(made.length).toBe(1)
  for (const [landing = '', commit = ''] of made) {
    expect(git('log', '-1', '--format=%B', commit).stdout).toContain(`This reverts commit ${landing}`)
  }
  expect(state()).toMatchObject({ checkouts: 1, left: [] })
})

test('a landing is undone while its last undo stands, however often it was taken back and given back', async () => {
  const engine = makeCaller()
  const made = makeGit(engine.files)
  const { $ } = withGit(engine, made)
  const call = (...args: string[]): void => {
    expect([args, made.run('/shop', args).exitCode]).toEqual([args, 0])
  }
  /** The commit the branch ends at after this call. */
  const after = (...args: string[]): string => {
    call(...args)
    return made.commitOf('HEAD') ?? ''
  }
  call('init', '-b', 'main')
  call('add', '-A')
  call('commit', '-m', 'first')
  call('switch', '-c', 'till')
  engine.files.set('/shop/till.txt', 'one\n')
  call('add', '-A')
  call('commit', '-m', 'Till')
  call('switch', 'main')
  const landing = after('merge', '--no-ff', '--no-edit', 'till')
  const isUndone = async (commit: string): Promise<boolean> => (await undoOf($, '/shop', commit)) !== null
  const found = [await isUndone(landing)]
  const undo = after('revert', '--no-edit', '-m', '1', landing)
  found.push(await isUndone(landing))
  for (let time = 0; time < 3; time += 1) {
    after('revert', '--no-edit', 'HEAD')
    found.push(await isUndone(landing))
  }
  expect(found).toEqual([false, true, false, true, false])
  // The first undo was given back, taken back again and given back.
  expect(await isUndone(undo)).toBe(true)
  await expect(isUndone('nowhere')).rejects.toThrow('git log ended with 128')
})
