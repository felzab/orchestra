// The commit that takes a landing back.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { isUndone, revert } from '../mod/io/revert.ts'
import { inProject, makeCaller, run, withGit } from './caller.ts'
import { makeGit } from './git.ts'

type Files = Readonly<Record<string, string | null>>

/** The folder /shop with git and these files, and what the tests of an undo do there. */
async function shop() {
  const start = { '/shop/a.txt': '1\n2\n3\n', '/shop/gone.txt': 'g\n', '/shop/own.txt': 'own\n' }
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
  /** The tip, what git names as changed, and every file, so that an undo which leaves anything behind differs. */
  const state = () => ({
    tip: made.commitOf('HEAD'),
    status: git('status', '--porcelain', '-z', '-uall', '--no-renames').stdout,
    files: [...files].filter(([path]) => path.startsWith('/shop/')).sort(),
    open: git('rev-parse', '--verify', '--quiet', 'REVERT_HEAD').stdout,
  })
  /** What happens once git has ended a revert, before the program hears of it. What it throws ends the call. */
  const after: { revert: () => void } = { revert: () => undefined }
  const process = {
    run: async (argv: readonly string[], init: object) => {
      const answer = await engine.$.process.run(argv, init)
      if (argv.includes('revert')) after.revert()
      return answer
    },
  }
  const $ = { ...engine.$, process } as unknown as EngineInterface
  const scope = await makeScope($, run)
  return { ...engine, git, write, commit, land, state, after, undo: (landing: string) => revert($, scope, landing) }
}

test('an undo touches the files of its landing alone, and one of an undo brings them back', async () => {
  const { land, undo, write, files, made } = await shop()
  const landing = land({ 'a.txt': 'till\n', 'new.txt': 'new\n', 'held.txt': 'held\n', 'gone.txt': null })
  write({ 'own.txt': 'unsaved\n' })
  made.held.add('/shop/held.txt')
  const texts = () => ['a', 'new', 'gone', 'own'].map((name) => files.get(`/shop/${name}.txt`))

  const undone = await undo(landing)
  // Git ends with 0 where a file that is to go stays, since another program holds it.
  expect(undone).toEqual({ kind: 'goes', commit: made.commitOf('HEAD'), said: [expect.stringContaining('- held.txt')] })
  expect(texts()).toEqual(['1\n2\n3\n', undefined, 'g\n', 'unsaved\n'])

  made.held.clear()
  files.delete('/shop/held.txt')
  expect(await undo(made.commitOf('HEAD') ?? '')).toEqual({ kind: 'goes', commit: made.commitOf('HEAD'), said: [] })
  expect(texts()).toEqual(['till\n', 'new\n', undefined, 'unsaved\n'])
})

test('where something of the person stands in the way nothing changes, and the answer names it', async () => {
  type Shop = Awaited<ReturnType<typeof shop>>
  const nowhere = '0123456789012345678901234567890123456789'
  const cases: readonly { says: readonly string[]; begin: (shop: Shop) => void; landing?: string }[] = [
    {
      says: ['> error: Your local changes', '\n- a.txt\n', 'in no Git commit yet'],
      begin: ({ write }) => {
        write({ 'a.txt': 'mine\n' })
      },
    },
    {
      says: ['\n- gone.txt\n', 'in no Git commit yet'],
      begin: ({ write }) => {
        write({ 'gone.txt': 'mine\n' })
      },
    },
    {
      // Git would write over this one and end with 0.
      says: ['\n- gone.txt\n', 'Git ignores them'],
      begin: ({ write, files }) => {
        files.set('/shop/.git/info/exclude', 'gone.txt\n')
        write({ 'gone.txt': 'mine\n' })
      },
    },
    {
      says: ['> error: your local changes would be overwritten by revert', 'as it was before'],
      begin: ({ write, git }) => {
        write({ 'own.txt': 'mine\n' })
        git('add', 'own.txt')
      },
    },
    { says: ['> fatal: bad revision'], begin: () => undefined, landing: nowhere },
    {
      says: ['does not hold what this landing changed'],
      begin: ({ git }) => {
        git('switch', '-c', 'other', 'HEAD~1')
      },
    },
  ]
  for (const { says, begin, landing } of cases) {
    const made = await shop()
    const landed = made.land({ 'a.txt': 'till\n', 'gone.txt': null })
    begin(made)
    const before = made.state()
    const { kind, text = '' } = { text: undefined, ...(await made.undo(landing ?? landed)) }
    expect([kind, ...says.map((words) => text.includes(words) || text)]).toEqual(['stops', ...says.map(() => true)])
    expect(made.state()).toEqual(before)
  }
})

test('a later change on the line beside the landing is named, and the undo that began is taken back', async () => {
  const { land, commit, undo, write, state } = await shop()
  const landing = land({ 'a.txt': '1\ntill\n3\n' })
  commit({ 'a.txt': '1\ntill\nmine\n' })
  write({ 'own.txt': 'unsaved\n' })
  const before = state()
  expect(await undo(landing)).toEqual({ kind: 'conflict', paths: ['a.txt'] })
  expect(state()).toEqual(before)
})

test('where git fails half way each file is put back, and the same undo then goes through', async () => {
  type Shop = Awaited<ReturnType<typeof shop>>
  const cases: readonly { says: string; begin: (shop: Shop) => void }[] = [
    { says: 'Another program holds a.txt open', begin: ({ made }) => made.held.add('/shop/a.txt') },
    { says: '> no ticket', begin: ({ made }) => made.hooks.set('prepare-commit-msg', 'no ticket\n') },
    { says: '> error: gpg failed', begin: ({ git }) => git('config', 'commit.gpgsign', 'true') },
    {
      says: 'longer than ten minutes',
      begin: ({ made, after }) => {
        made.hooks.set('prepare-commit-msg', 'it is ended before it answers\n')
        after.revert = () => {
          throw new Error('git did not finish within 600000ms')
        }
      },
    },
  ]
  for (const { says, begin } of cases) {
    const shopMade = await shop()
    const { land, undo, write, state, made, git, after } = shopMade
    const landing = land({ 'a.txt': 'till\n', 'new.txt': 'new\n', 'gone.txt': null })
    write({ 'own.txt': 'unsaved\n', 'mine.txt': 'untracked\n' })
    const before = state()
    begin(shopMade)
    const stopped = await undo(landing)
    expect(stopped).toEqual({ kind: 'stops', text: expect.stringContaining(says) })
    expect(stopped).toMatchObject({ text: expect.stringContaining('as it was before') })
    expect(state()).toEqual(before)

    made.held.clear()
    made.hooks.clear()
    git('config', 'commit.gpgsign', 'false')
    after.revert = () => undefined
    expect((await undo(landing)).kind).toBe('goes')
  }
})

test('an undo whose hook did not end after the commit counts as made', async () => {
  const { land, undo, after, made } = await shop()
  const landing = land({ 'a.txt': 'till\n' })
  after.revert = () => {
    throw new Error('git did not finish within 600000ms')
  }
  expect(await undo(landing)).toEqual({ kind: 'goes', commit: made.commitOf('HEAD'), said: [] })
})

test('what git left half way and could not put back is named', async () => {
  const { land, undo, after, made, files } = await shop()
  const landing = land({ 'a.txt': 'till\n', 'gone.txt': null })
  made.hooks.set('prepare-commit-msg', 'no ticket\n')
  after.revert = () => files.set('/shop/.git/index.lock', '')
  const stopped = await undo(landing)
  expect(stopped).toMatchObject({ kind: 'stops', text: expect.stringContaining('\n- a.txt\n- gone.txt\n') })
  expect(stopped).not.toMatchObject({ text: expect.stringContaining('as it was before') })
})

test('a merge, a revert or a cherry-pick of the person stays open, and the answer names its end', async () => {
  for (const kind of ['merge', 'revert', 'cherry-pick']) {
    const { land, commit, undo, git, state } = await shop()
    const landing = land({ 'new.txt': 'new\n' })
    git('switch', '-c', 'side')
    const side = commit({ 'a.txt': 'side\n' })
    git('switch', 'main')
    const own = commit({ 'a.txt': 'own\n' })
    if (kind === 'revert') commit({ 'a.txt': 'later\n' })
    git(kind, ...(kind === 'merge' ? ['--no-ff', '--no-edit'] : []), kind === 'revert' ? own : side)
    const head = `${kind.toUpperCase().replace('-', '_')}_HEAD`
    const open = () => git('rev-parse', '--verify', '--quiet', head).stdout
    const before = [state(), open()]
    expect(open()).not.toBe('')
    expect(await undo(landing)).toEqual({ kind: 'stops', text: expect.stringContaining(`git ${kind} --abort`) })
    expect([state(), open()]).toEqual(before)
  }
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
  const found = [await isUndone($, '/shop', landing)]
  const undo = after('revert', '--no-edit', '-m', '1', landing)
  found.push(await isUndone($, '/shop', landing))
  for (let time = 0; time < 3; time += 1) {
    after('revert', '--no-edit', 'HEAD')
    found.push(await isUndone($, '/shop', landing))
  }
  expect(found).toEqual([false, true, false, true, false])
  // The first undo was given back, taken back again and given back.
  expect(await isUndone($, '/shop', undo)).toBe(true)
  await expect(isUndone($, '/shop', 'nowhere')).rejects.toThrow('git log ended with 128')
})
