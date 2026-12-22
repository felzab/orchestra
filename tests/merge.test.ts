// The two merges of a landing: what each leaves in the checkout, in the agent's tree and in its record.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { mergeInTree, mergeLast } from '../mod/io/merge.ts'
import { agentFiles, data, landingOf, makeCaller, withGit } from './caller.ts'
import { makeGit } from './git.ts'

const tree = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'
const record = `${data}/shop/agents/S1-BUILD.json`

type Files = Readonly<Record<string, string | null>>

/** The session's branch checked out in /shop and the agent's tree beside it, both at one commit of these files. */
async function project(files: Files) {
  const made = makeCaller({ files: { ...agentFiles('a7', 'S1-BUILD'), '/shop/a.txt': 'a\n' } })
  const git = makeGit(made.files)
  const commit = (folder: string, changes: Files): void => {
    for (const [path, text] of Object.entries(changes)) {
      if (text === null) made.files.delete(`${folder}/${path}`)
      else made.files.set(`${folder}/${path}`, text)
    }
    git.run(folder, ['add', '-A'])
    git.run(folder, ['commit', '-m', 'Work'])
  }
  git.run('/shop', ['init', '-b', 'shop-1'])
  made.files.set('/shop/.git/info/exclude', '.claude/\n')
  commit('/shop', files)
  git.run('/shop', ['worktree', 'add', '-b', branch, tree])
  const engine = withGit(made, git)

  /** Each merge that was asked for, with its options. */
  const merges: (readonly string[])[] = []
  /** What happens once git has ended a merge, before the program hears of it. What it throws ends the call. */
  const after: { merge: () => void } = { merge: () => undefined }
  const run = async (argv: readonly string[], init: object) => {
    const answer = await engine.$.process.run(argv, init)
    if (argv.includes('--no-ff')) {
      merges.push(argv)
      after.merge()
    }
    return answer
  }
  const $ = { ...engine.$, process: { run } } as unknown as EngineInterface
  /** The tip, what git names as changed, and every file, so that a merge which leaves anything behind differs. */
  const stateOf = (folder: string) => ({
    tip: git.run(folder, ['rev-parse', 'HEAD']).stdout,
    status: git.run(folder, ['status', '--porcelain', '-z', '-uall', '--no-renames']).stdout,
    files: [...made.files].filter(([path]) => path.startsWith(`${folder}/`)).sort(),
    isOpen: git.run(folder, ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD']).exitCode === 0,
  })
  return { ...engine, $, git, commit, stateOf, merges, after, landing: await landingOf($) }
}

const both = [
  { merge: mergeInTree, into: tree, from: '/shop' },
  { merge: mergeLast, into: '/shop', from: tree },
]

test("the merge in the tree is noted once, and the landing is one commit beside the person's change", async () => {
  const { $, git, commit, files, landing } = await project({ 'a.txt': 'a\n', 'own.txt': 'own\n' })
  commit('/shop', { 'other.txt': 'other\n' })
  commit(tree, { 'a.txt': 'till\n' })
  files.set('/shop/own.txt', 'unsaved\n')
  const noted = () => (JSON.parse(files.get(record) ?? '') as { landCommits?: string[] }).landCommits

  expect(await mergeInTree($, landing)).toEqual({ kind: 'goes', said: [] })
  const inTree = git.commitOf(branch) ?? ''
  expect(noted()).toEqual([inTree])
  expect(await mergeInTree($, landing)).toEqual({ kind: 'goes', said: [] })
  expect(noted()).toEqual([inTree])

  const before = git.commitOf('shop-1') ?? ''
  expect(await mergeLast($, landing)).toEqual({ kind: 'goes', said: [], commit: git.commitOf('shop-1') })
  expect(git.run('/shop', ['log', '-1', '--format=%P']).stdout).toBe(`${before} ${inTree}\n`)
  expect([files.get('/shop/a.txt'), files.get('/shop/own.txt')]).toEqual(['till\n', 'unsaved\n'])
  // Everything is in the session's branch by now, so there is no second landing to report.
  expect((await mergeLast($, landing)).kind).toBe('stops')
})

test('a conflict is taken back where it arose, with each file named as it is called', async () => {
  for (const { merge, into } of both) {
    const { $, commit, files, stateOf, landing } = await project({
      'a.txt': 'a\n',
      'gone.txt': 'g\n',
      'own.txt': 'own\n',
    })
    commit('/shop', { 'a.txt': 'one\n', 'gone.txt': null, 'über uns.txt': 'one\n' })
    commit(tree, { 'a.txt': 'two\n', 'gone.txt': 'two\n', 'über uns.txt': 'two\n' })
    files.set(`${into}/own.txt`, 'unsaved\n')
    const before = [stateOf('/shop'), stateOf(tree)]
    const merged = await merge($, landing)
    expect(merged.kind === 'stops' ? merged.text.match(/^- .*$/gm) : null).toEqual([
      '- a.txt',
      '- gone.txt',
      '- über uns.txt',
    ])
    expect([stateOf('/shop'), stateOf(tree)]).toEqual(before)
  }
})

test("what the set-up changed is put back before the merge, by its literal name, and the agent's own commit stays", async () => {
  const names = ['app/[id].tsx', 'über uns.txt', '-x.txt']
  const { $, git, commit, files, landing } = await project({
    ...Object.fromEntries(names.map((path) => [path, 'old\n'])),
    'app/i.tsx': 'old\n',
    'lock.txt': 'old\n',
  })
  commit('/shop', Object.fromEntries(names.map((path) => [path, 'landed\n'])))
  commit(tree, { 'lock.txt': 'by the agent\n' })
  for (const path of [...names, 'app/i.tsx']) files.set(`${tree}/${path}`, 'by the set-up\n')
  // One of them is staged too, which a checkout from the index would leave as it is.
  git.run(tree, ['add', './-x.txt'])
  const left = [...names, 'lock.txt'].map((path) => ({ path, isNew: false, size: 14, mtimeMs: 0 }))

  expect((await mergeInTree($, { ...landing, leftBySetUp: { files: left } })).kind).toBe('goes')
  expect(names.map((path) => files.get(`${tree}/${path}`))).toEqual(names.map(() => 'landed\n'))
  expect(files.get(`${tree}/lock.txt`)).toBe('by the agent\n')
  // It stands in no list of the set-up's, so nobody may take it back.
  expect(files.get(`${tree}/app/i.tsx`)).toBe('by the set-up\n')
})

test('new files left beside one that is held go, one of another content stays, and the same call then merges', async () => {
  for (const { merge, into, from } of both) {
    const { $, git, commit, files, stateOf, after, landing } = await project({ 'a.txt': 'a\n' })
    commit(from, { 'a.txt': 'b\n', 'new/deep/one.txt': 'one\n', 'new/two.txt': 'two\n' })
    const before = stateOf(into)
    git.held.add(`${into}/a.txt`)
    after.merge = () => files.set(`${into}/new/two.txt`, 'written by somebody else meanwhile\n')
    const merged = await merge($, landing)
    expect(merged).toMatchObject({ kind: 'stops', text: expect.stringContaining("'a.txt'") })
    expect(merged).toMatchObject({ text: expect.stringContaining('- new/two.txt') })
    expect(files.get(`${into}/new/two.txt`)).toBe('written by somebody else meanwhile\n')
    expect(await $.fs.exists(`${into}/new/deep`)).toBe(false)
    files.delete(`${into}/new/two.txt`)
    expect(stateOf(into)).toEqual(before)

    git.held.clear()
    after.merge = () => undefined
    expect((await merge($, landing)).kind).toBe('goes')
  }
})

test('whatever else ends a merge, all is as before it and the result says why', async () => {
  const cases: readonly {
    readonly says: string
    readonly begin: (made: Awaited<ReturnType<typeof project>>, into: string) => void
  }[] = [
    { says: 'the hook says no', begin: ({ git }) => git.hooks.set('pre-merge-commit', 'the hook says no\n') },
    { says: 'gpg failed', begin: ({ git }) => git.run('/shop', ['config', 'commit.gpgsign', 'true']) },
    {
      says: 'own.txt',
      begin: ({ git }, into) => git.unreadable.add(`${into}/own.txt`),
    },
    {
      // The merge would change the file too, and what is staged there is still the person's.
      says: 'would be overwritten',
      begin: ({ git, files }, into) => {
        files.set(`${into}/a.txt`, 'staged\n')
        git.run(into, ['add', 'a.txt'])
      },
    },
    // It holds what the branch brings there too, so only that it stood there before keeps it.
    { says: 'new.txt', begin: ({ files }, into) => files.set(`${into}/new.txt`, 'new\n') },
    {
      // Git refuses its own way back over such a file, so the hook's change is kept elsewhere first.
      says: '/scratch/S1-BUILD/changed-in-merge-',
      begin: ({ git, files, after }, into) => {
        git.hooks.set('pre-merge-commit', 'reformatted\n')
        after.merge = () => files.set(`${into}/a.txt`, 'b, reformatted\n')
      },
    },
    {
      says: 'ten minutes',
      begin: ({ git, after }) => {
        git.hooks.set('commit-msg', 'it is ended before it answers\n')
        after.merge = () => {
          throw new Error('git did not finish within 600000ms')
        }
      },
    },
    {
      // Cut off during `pre-merge-commit`: everything is staged, and git has not written MERGE_HEAD yet.
      says: 'ten minutes',
      begin: ({ git, files, after }, into) => {
        git.held.add(`${into}/a.txt`)
        after.merge = () => {
          git.held.clear()
          files.set(`${into}/a.txt`, 'b\n')
          files.set(`${into}/new.txt`, 'new\n')
          git.run(into, ['add', 'a.txt', 'new.txt'])
          throw new Error('git did not finish within 600000ms')
        }
      },
    },
  ]
  for (const { merge, into, from } of both) {
    for (const { says, begin } of cases) {
      const made = await project({ 'a.txt': 'a\n', 'own.txt': 'own\n' })
      made.commit(from, { 'a.txt': 'b\n', 'new.txt': 'new\n' })
      made.files.set(`${into}/own.txt`, 'unsaved\n')
      begin(made, into)
      const before = [made.stateOf('/shop'), made.stateOf(tree)]
      expect(await merge(made.$, made.landing)).toMatchObject({ kind: 'stops', text: expect.stringContaining(says) })
      expect([made.stateOf('/shop'), made.stateOf(tree)]).toEqual(before)
    }
  }
})

test('a fault in the call of a merge stays a fault, once what it had begun is put back', async () => {
  for (const { merge, into, from } of both) {
    const { $, git, commit, stateOf, after, landing } = await project({ 'a.txt': 'a\n' })
    commit(from, { 'a.txt': 'b\n' })
    git.hooks.set('commit-msg', 'it is ended before it answers\n')
    after.merge = () => {
      throw new Error('planted')
    }
    const before = stateOf(into)
    await expect(merge($, landing)).rejects.toThrow('planted')
    expect(stateOf(into)).toEqual(before)
  }
})

test('a change the person staged stops the landing, and one whose staged version is not on the disk is named', async () => {
  const { $, git, commit, files, stateOf, merges, landing } = await project({
    'a.txt': 'a\n',
    'b.txt': 'b\n',
    'c.txt': 'c\n',
  })
  commit(tree, { 'a.txt': 'till\n' })
  files.set('/shop/b.txt', 'staged\n')
  files.set('/shop/c.txt', 'staged\n')
  git.run('/shop', ['add', '-A'])
  files.set('/shop/c.txt', 'changed since\n')
  const before = stateOf('/shop')
  const merged = await mergeLast($, landing)
  expect(merged.kind === 'stops' ? merged.text.match(/^- .*$/gm) : null).toEqual(['- c.txt'])
  expect(stateOf('/shop')).toEqual(before)
  // The made-up git stashes nothing by itself: git would, and unstage the change, where the person has set it so.
  expect(merges[0]?.slice(-6, -3)).toEqual(['-c', 'merge.autoStash=false', 'merge'])
})

test("a merge the person has open in the checkout is not the landing's and stays open", async () => {
  const { $, git, commit, stateOf, landing } = await project({ 'a.txt': 'a\n', 'b.txt': 'b\n' })
  commit(tree, { 'a.txt': 'till\n' })
  git.run('/shop', ['switch', '-c', 'side'])
  commit('/shop', { 'b.txt': 'one\n' })
  git.run('/shop', ['switch', 'shop-1'])
  commit('/shop', { 'b.txt': 'two\n' })
  git.run('/shop', ['merge', '--no-ff', '--no-edit', 'side'])
  const before = stateOf('/shop')
  expect(before.isOpen).toBe(true)
  expect((await mergeLast($, landing)).kind).toBe('stops')
  expect(stateOf('/shop')).toEqual(before)
})

test('a merge whose commit stands is made, and an old file that another program holds is named', async () => {
  for (const { merge, into, from } of both) {
    const { $, git, commit, files, after, landing } = await project({ 'a.txt': 'a\n', 'old/a.txt': 'a\n' })
    commit(from, { 'old/a.txt': null, 'new.txt': 'new\n' })
    git.held.add(`${into}/old/a.txt`)
    // As where the hook `post-merge` does not end, which git runs behind the commit.
    after.merge = () => {
      throw new Error('git did not finish within 600000ms')
    }
    const merged = await merge($, landing)
    expect(merged).toMatchObject({ kind: 'goes', said: [expect.stringContaining('- old/a.txt')] })
    expect(files.get(`${into}/new.txt`)).toBe('new\n')
  }
})

test('a merge that cannot be taken back stays whole in the folder, and the result says so', async () => {
  const { $, git, commit, files, after, stateOf, landing } = await project({ 'a.txt': 'a\n' })
  commit(tree, { 'a.txt': 'b\n', 'new.txt': 'new\n' })
  // Cut off in the hook `pre-merge-commit`, during which somebody staged a version of their own.
  git.held.add('/shop/a.txt')
  after.merge = () => {
    git.held.clear()
    files.set('/shop/a.txt', 'mine\n')
    files.set('/shop/new.txt', 'new\n')
    git.run('/shop', ['add', '-A'])
    throw new Error('git did not finish within 600000ms')
  }
  expect(await mergeLast($, landing)).toMatchObject({ kind: 'stops', text: expect.stringContaining('- a.txt') })
  expect(stateOf('/shop').status).toBe('M  a.txt\0A  new.txt\0')
  expect(files.get('/shop/a.txt')).toBe('mine\n')

  git.run('/shop', ['reset', '--merge'])
  git.hooks.set('commit-msg', 'no\n')
  after.merge = () => files.set('/shop/.git/index.lock', '')
  expect(await mergeLast($, landing)).toMatchObject({ kind: 'stops', text: expect.stringContaining('index.lock') })
  expect([stateOf('/shop').isOpen, files.get('/shop/new.txt')]).toEqual([true, 'new\n'])
})

test('a merge in the tree that cannot be noted is taken back, and the result names the record', async () => {
  const { $, commit, holdFile, stateOf, landing } = await project({ 'a.txt': 'a\n' })
  commit('/shop', { 'b.txt': 'b\n' })
  holdFile(record, 'EBUSY', 1000)
  const before = stateOf(tree)
  expect(await mergeInTree($, landing)).toMatchObject({
    kind: 'stops',
    text: expect.stringContaining(record),
  })
  expect(stateOf(tree)).toEqual(before)
})
